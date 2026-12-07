package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
)

type installedApp struct {
	id, product, name, state, release string
	previous, pending, policy, secret *string
	generation, revision              int64
}

const installedAppSQL = `SELECT a.id,a.product,a.instance_name,a.state,a.release_json,a.previous_json,a.pending_json,p.policy,a.secret_ref,a.generation,a.revision
 FROM server_apps a LEFT JOIN server_app_audiences p ON a.id=p.instance_id WHERE a.org_id=?`

type appScanner interface{ Scan(...any) error }

func scanApp(row appScanner) (installedApp, error) {
	var a installedApp
	err := row.Scan(&a.id, &a.product, &a.name, &a.state, &a.release, &a.previous, &a.pending, &a.policy, &a.secret, &a.generation, &a.revision)
	return a, err
}
func getInstalled(ctx context.Context, db queryer, org, id string) (installedApp, error) {
	return scanApp(db.QueryRowContext(ctx, installedAppSQL+" AND a.id=?", org, id))
}
func releaseObject(raw string) (settingObject, error) {
	var release settingObject
	if err := json.Unmarshal([]byte(raw), &release); err != nil {
		return nil, err
	}
	if release["tools"] == nil {
		for plural, single := range map[string]string{"tools": "tool", "prompts": "prompt", "skills": "skill"} {
			release[plural] = []any{release[single]}
			delete(release, single)
		}
	}
	return release, nil
}
func appPolicy(raw *string) (settingObject, error) {
	if raw == nil {
		return settingObject{"mode": "all"}, nil
	}
	var p settingObject
	err := json.Unmarshal([]byte(*raw), &p)
	return p, err
}
func releaseCredentialFields(release settingObject) []settingObject {
	if fields, ok := release["credentialFields"].([]any); ok {
		result := make([]settingObject, len(fields))
		for i, field := range fields {
			result[i], _ = field.(settingObject)
		}
		return result
	}
	if release["artifact"] != nil && release["adapter"] == "node/mcp-no-credentials" {
		return nil
	}
	return []settingObject{{"key": "key", "label": "企业 Key"}}
}
func (s control) appList(ctx context.Context, actor user, admin bool) (settingObject, error) {
	query := installedAppSQL
	if !admin {
		query += " AND a.state='published'"
	}
	rows, err := s.db.QueryContext(ctx, query+" ORDER BY a.product", actor.OrgID)
	if err != nil {
		return nil, err
	}
	list := []installedApp{}
	for rows.Next() {
		item, err := scanApp(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		list = append(list, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	rules := map[string]settingObject{}
	if admin {
		rows, err = s.db.QueryContext(ctx, "SELECT t.instance_id,t.tool_name,t.policy FROM server_app_tool_audiences t JOIN server_apps a ON a.id=t.instance_id WHERE a.org_id=?", actor.OrgID)
		if err != nil {
			return nil, err
		}
		defer rows.Close()
		for rows.Next() {
			var id, tool, raw string
			if err = rows.Scan(&id, &tool, &raw); err != nil {
				return nil, err
			}
			p, err := appPolicy(&raw)
			if err != nil {
				return nil, err
			}
			if rules[id] == nil {
				rules[id] = settingObject{}
			}
			rules[id][tool] = p
		}
		if err := rows.Err(); err != nil {
			return nil, err
		}
		rows.Close()
	}
	apps := []settingObject{}
	for _, app := range list {
		if !admin {
			allowed, err := permits(app.policy, actor)
			if err != nil {
				return nil, err
			}
			if !allowed {
				continue
			}
		}
		result, err := releaseObject(app.release)
		if err != nil {
			return nil, err
		}
		for plural, single := range map[string]string{"tools": "tool", "prompts": "prompt", "skills": "skill"} {
			if values, ok := result[plural].([]any); ok && len(values) > 0 {
				result[single] = values[0]
			}
		}
		if app.name != "" {
			result["displayName"] = asText(result["displayName"]) + " · " + app.name
		}
		result["instanceName"] = app.name
		result["instanceId"] = app.id
		result["state"] = app.state
		result["generation"] = app.generation
		if admin {
			result["audience"], err = appPolicy(app.policy)
			if err != nil {
				return nil, err
			}
			result["toolAudiences"] = settingObject{}
			if rules[app.id] != nil {
				result["toolAudiences"] = rules[app.id]
			}
			result["revision"] = app.revision
			result["pending"] = nil
			result["previousVersion"] = nil
			if app.pending != nil {
				result["pending"], err = releaseObject(*app.pending)
				if err != nil {
					return nil, err
				}
			}
			if app.previous != nil {
				p, err := releaseObject(*app.previous)
				if err != nil {
					return nil, err
				}
				result["previousVersion"] = p["version"]
			}
			keys := []string{}
			if app.secret != nil {
				values, err := s.newAPI.store.Get("server-app", *app.secret)
				if err != nil {
					return nil, err
				}
				for k := range values {
					keys = append(keys, k)
				}
				slices.Sort(keys)
			}
			configured, required := len(keys) > 0, false
			for _, field := range releaseCredentialFields(result) {
				if field["required"] == false {
					continue
				}
				required = true
				if !slices.Contains(keys, asText(field["key"])) {
					configured = false
				}
			}
			result["requiresKey"] = required
			result["configured"] = configured
			result["configuredKeys"] = keys
		}
		apps = append(apps, result)
	}
	return settingObject{"apps": apps}, nil
}
func appInstaller(a *accessClaims, u user) error {
	if !isAdmin(a) {
		return problem(403, "System administrator permission is required")
	}
	for _, r := range u.Roles {
		if r.SystemKey != nil && *r.SystemKey == "admin" {
			return nil
		}
	}
	if u.Role == "admin" {
		return nil
	}
	return problem(403, "仅企业管理员可以安装、更新和卸载应用")
}

func (s control) appActor(r *http.Request, admin bool, operation string) (*accessClaims, user, error) {
	ctx := r.Context()
	a, err := authenticate(ctx, s.db, bearer(r))
	if err != nil {
		return nil, user{}, err
	}
	if a == nil {
		return nil, user{}, problem(401, "请登录 Moss")
	}
	u, _, err := identity(ctx, s.db, a.Subject, a.Organization)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, u, err
	}
	if !admin {
		return a, u, currentScope(ctx, s.db, a, "sessions:create")
	}
	if slices.Contains([]string{"import", "install", "stage", "rollback", "discard", "uninstall", "repair"}, operation) {
		if err := appInstaller(a, u); err != nil {
			return nil, u, err
		}
	}
	var names []string
	switch operation {
	case "server-apps", "runtime", "preview":
		names = []string{"install", "configure", "publish"}
	case "versions":
		names = []string{"install", "publish"}
	case "audit":
		names = []string{"audit"}
	case "audience-options", "tool-audience", "audience", "publish", "disable":
		names = []string{"publish"}
	case "configure":
		names = []string{"configure"}
	case "market", "import", "install", "stage", "rollback", "discard", "uninstall", "repair":
		names = []string{"install"}
	default:
		return nil, u, problem(404, "Not found")
	}
	scopes := []string{"admin:settings"}
	for _, name := range names {
		scopes = append(scopes, "server-apps:"+name)
	}
	return a, u, anyCurrentScope(a, u, scopes)
}

// Convert text columns returned as []byte by MySQL and as string by SQLite.
func appRecords(ctx context.Context, db queryer, query string, args ...any) ([]settingObject, error) {
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	cols, err := rows.Columns()
	if err != nil {
		return nil, err
	}
	list := []settingObject{}
	for rows.Next() {
		values := make([]any, len(cols))
		pointers := make([]any, len(cols))
		for i := range values {
			pointers[i] = &values[i]
		}
		if err := rows.Scan(pointers...); err != nil {
			return nil, err
		}
		row := settingObject{}
		for i, name := range cols {
			value := values[i]
			if b, ok := value.([]byte); ok {
				value = string(b)
			}
			row[name] = value
		}
		list = append(list, row)
	}
	return list, rows.Err()
}

func (s control) appDirectory(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(r.URL.Path, "/")
	op := parts[len(parts)-1]
	admin := strings.HasPrefix(r.URL.Path, "/api/v1/admin/")
	a, u, err := s.appActor(r, admin, op)
	if err != nil {
		sendError(w, err)
		return
	}
	ctx := r.Context()
	var result any
	switch op {
	case "server-apps":
		result, err = s.appList(ctx, u, admin)
	case "market":
		catalog, e := s.market(ctx, true)
		if e != nil {
			err = e
			break
		}
		values := r.URL.Query()
		limit, offset := int64(500), int64(0)
		for key, target := range map[string]*int64{"limit": &limit, "offset": &offset} {
			if values.Has(key) {
				*target, err = strconv.ParseInt(values.Get(key), 10, 64)
				if err != nil {
					break
				}
			}
		}
		if err != nil || limit < 1 || limit > 500 || offset < 0 || offset > 1<<53-1 {
			err = problem(400, "市场分页无效")
			break
		}
		total := int64(len(catalog.Apps))
		result = settingObject{"apps": catalog.Apps[min(offset, total):min(offset+limit, total)], "offline": catalog.Offline, "verifiedAt": catalog.VerifiedAt, "total": total}
	case "audience-options":
		options := settingObject{}
		for _, tbl := range []string{"users", "departments", "roles"} {
			sql := "SELECT id,name FROM " + tbl + " WHERE org_id=? ORDER BY name,id"
			if tbl == "users" {
				sql = "SELECT u.id,u.name,u.email,d.name AS department FROM users u LEFT JOIN departments d ON d.id=u.department_id AND d.org_id=u.org_id WHERE u.org_id=? AND u.deleted_at IS NULL AND u.status='active' ORDER BY u.name,u.id"
			}
			options[tbl], err = appRecords(ctx, s.db, sql, a.Organization)
			if err != nil {
				break
			}
		}
		result = options
	case "versions":
		id := r.PathValue("id")
		_, err = getInstalled(ctx, s.db, a.Organization, id)
		if errors.Is(err, sql.ErrNoRows) {
			err = problem(404, "应用实例不存在")
		}
		if err == nil {
			var events []settingObject
			events, err = appRecords(ctx, s.db, "SELECT id,operation,created_at FROM server_app_audit WHERE org_id=? AND instance_id=? AND (operation='install' OR operation LIKE 'publish/%') ORDER BY created_at DESC,id DESC LIMIT 100", a.Organization, id)
			result = settingObject{"events": events}
		}
	}
	if err != nil {
		sendError(w, err)
		return
	}
	appJSON(w, 200, result)
}
