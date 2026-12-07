package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"reflect"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

func appHostRequest(ctx context.Context, method, path, contentType string, body io.Reader, timeout time.Duration) (*http.Response, error) {
	host := os.Getenv("MOSS_SERVER_APP_HOST_URL")
	if host == "" {
		return nil, problem(503, "应用容器宿主未配置")
	}
	base, err := url.Parse(host)
	if err != nil {
		return nil, err
	}
	u, err := base.Parse(path)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, method, u.String(), body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+os.Getenv("MOSS_SERVER_APP_GATEWAY_SECRET"))
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	client := http.Client{Timeout: timeout, CheckRedirect: noRedirect}
	return client.Do(req)
}
func syncApp(ctx context.Context, id string, revision *int64) error {
	path := "/sync/" + id
	if revision != nil {
		path += "/prepare/" + strconv.FormatInt(*revision, 10)
	}
	res, err := appHostRequest(ctx, "POST", path, "", nil, 120*time.Second)
	if err == nil {
		defer res.Body.Close()
		if res.StatusCode/100 == 2 {
			return nil
		}
	}
	if os.Getenv("MOSS_SERVER_APP_HOST_URL") == "" {
		return problem(503, "应用容器宿主未配置")
	}
	return problem(503, "配置已保存，应用容器尚未就绪。宿主将自动重试，请检查宿主日志。")
}
func (s control) importRelease(w http.ResponseWriter, r *http.Request) (marketRelease, error) {
	var release marketRelease
	if os.Getenv("MOSS_SERVER_APP_HOST_URL") == "" {
		return release, problem(503, "应用容器宿主未配置")
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 10<<20))
	if err != nil {
		var large *http.MaxBytesError
		if errors.As(err, &large) {
			return release, problem(413, "ZIP 最大为 10 MiB")
		}
		return release, err
	}
	res, err := appHostRequest(r.Context(), "POST", "/packages/import", "application/zip", bytes.NewReader(data), 60*time.Second)
	if err != nil {
		return release, err
	}
	defer res.Body.Close()
	if res.StatusCode/100 != 2 {
		msg := "无法导入安装包"
		if res.StatusCode == 400 {
			msg = "服务端 ZIP 应包含 server.mjs，可附带有效的 release.json"
		}
		return release, problem(res.StatusCode, msg)
	}
	var parsed struct {
		SHA256   string
		Manifest settingObject
	}
	if err = json.NewDecoder(res.Body).Decode(&parsed); err != nil {
		return release, err
	}
	if parsed.Manifest == nil {
		catalog, err := s.market(r.Context(), true)
		if err != nil {
			return release, err
		}
		var matches []marketRelease
		for _, item := range catalog.Apps {
			if a := item.Artifact; a != nil && a.SHA256 == parsed.SHA256 && a.Size == len(data) {
				matches = append(matches, item)
			}
		}
		if len(matches) != 1 {
			return release, problem(400, "无法从市场唯一识别此 ZIP，请在包内提供 release.json")
		}
		return matches[0], nil
	}
	m := parsed.Manifest
	if m["adapter"] != "node/mcp" && m["adapter"] != "node/mcp-no-credentials" {
		return release, problem(400, "服务端 ZIP 需要 Node MCP 适配器")
	}
	for k, v := range map[string]any{"tools": []string{}, "prompts": []string{}, "skills": []any{}, "description": ""} {
		if _, ok := m[k]; !ok {
			m[k] = v
		}
	}
	m["artifact"] = marketArtifact{"node", "moss-upload:" + parsed.SHA256, parsed.SHA256, len(data)}
	raw, err := json.Marshal(m)
	if err != nil {
		return release, err
	}
	release, err = parseRelease(raw, false)
	if err != nil {
		return release, problem(400, "release.json 中的应用信息或能力声明无效")
	}
	return release, nil
}
func findRelease(catalog appCatalog, id, version string) (marketRelease, bool) {
	for _, item := range catalog.Apps {
		if item.ID == id && item.Version == version {
			return item, true
		}
	}
	return marketRelease{}, false
}
func saveAppAudience(ctx context.Context, tx *sql.Tx, org, id, tool string, input json.RawMessage) error {
	var policy fields
	invalid := problem(400, "授权范围无效")
	if json.Unmarshal(input, &policy) != nil {
		return invalid
	}
	mode := stringField(policy, "mode")
	if mode == "all" {
		if len(policy) != 1 {
			return invalid
		}
	} else if mode == "selected" {
		if len(policy) != 4 {
			return invalid
		}
		for _, table := range []string{"users", "departments", "roles"} {
			var values []string
			if json.Unmarshal(policy[table], &values) != nil || values == nil || len(values) > 200 {
				return invalid
			}
			ids := []any{}
			for _, v := range values {
				if !lengthIn(v, 1, 128) {
					return invalid
				}
				if !slices.Contains(ids, any(v)) {
					ids = append(ids, v)
				}
			}
			if len(ids) == 0 {
				continue
			}
			query := "SELECT COUNT(*) FROM " + table + " WHERE org_id=?"
			if table == "users" {
				query += " AND deleted_at IS NULL AND status='active'"
			}
			query += " AND id IN (" + strings.TrimSuffix(strings.Repeat("?,", len(ids)), ",") + ")"
			var count int
			if err := tx.QueryRowContext(ctx, query, append([]any{org}, ids...)...).Scan(&count); err != nil {
				return err
			}
			if count != len(ids) {
				return problem(400, "授权对象不属于当前企业或已删除")
			}
		}
	} else {
		return invalid
	}
	if tool != "" {
		_, err := tx.ExecContext(ctx, "DELETE FROM server_app_tool_audiences WHERE instance_id=? AND tool_name=?", id, tool)
		if err != nil || mode == "all" {
			return err
		}
		_, err = tx.ExecContext(ctx, "INSERT INTO server_app_tool_audiences(instance_id,tool_name,policy) VALUES(?,?,?)", id, tool, string(input))
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM server_app_audiences WHERE instance_id=?", id); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, "INSERT INTO server_app_audiences(instance_id,policy) VALUES(?,?)", id, string(input))
	return err
}

var instanceControls = regexp.MustCompile("[[:cntrl:]]")

func (s control) installApp(w http.ResponseWriter, r *http.Request, a *accessClaims, actor user, importing bool) (any, error) {
	ctx := r.Context()
	var release marketRelease
	var err error
	var f fields
	name := ""
	if importing {
		release, err = s.importRelease(w, r)
	} else {
		f, err = readLimitedObject(w, r, 8192)
		if err != nil {
			return nil, err
		}
		if f["instanceName"] != nil && string(f["instanceName"]) != "null" {
			var ok bool
			name, ok = f.str("instanceName")
			if !ok || jsLength(name) > 64 || instanceControls.MatchString(name) || strings.TrimSpace(name) != name {
				return nil, problem(400, "实例名称无效")
			}
		}
		if id := stringField(f, "sourceInstance"); id != "" && name != "" {
			src, e := getInstalled(ctx, s.db, a.Organization, id)
			if e != nil && !errors.Is(e, sql.ErrNoRows) {
				return nil, e
			}
			if e == nil {
				m, e := parseRelease([]byte(src.release), false)
				if e != nil {
					return nil, e
				}
				if m.Artifact != nil && strings.HasPrefix(m.Artifact.URL, "moss-upload:") && m.ID == stringField(f, "id") && m.Version == stringField(f, "version") {
					release = m
				}
			}
		}
		if release.ID == "" {
			catalog, e := s.market(ctx, false)
			if e != nil {
				return nil, e
			}
			var found bool
			release, found = findRelease(catalog, stringField(f, "id"), stringField(f, "version"))
			if !found {
				return nil, problem(404, "市场中没有此发行版本")
			}
		}
	}
	if err != nil {
		return nil, err
	}
	if release.Artifact != nil && os.Getenv("MOSS_SERVER_APP_HOST_URL") == "" {
		return nil, problem(503, "应用容器宿主未配置")
	}
	if f["audience"] != nil {
		if err := anyCurrentScope(a, actor, []string{"admin:settings", "server-apps:publish"}); err != nil {
			return nil, err
		}
	}
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	raw, err := canonicalJSON(release)
	if err != nil {
		return nil, err
	}
	var id, existing string
	var pending *string
	out := settingObject{}
	err = tx.QueryRowContext(ctx, "SELECT id,release_json,pending_json FROM server_apps WHERE org_id=? AND product=? AND instance_name=?", a.Organization, release.ID, name).Scan(&id, &existing, &pending)
	if errors.Is(err, sql.ErrNoRows) {
		id = uuid.NewString()
		if _, err = tx.ExecContext(ctx, "INSERT INTO server_apps(id,org_id,product,release_json,state,instance_name) VALUES(?,?,?,?,'draft',?)", id, a.Organization, release.ID, raw, name); err != nil {
			return nil, err
		}
		if f["audience"] != nil {
			if err = saveAppAudience(ctx, tx, a.Organization, id, "", f["audience"]); err != nil {
				return nil, err
			}
		}
		_, err = auditApp(ctx, tx, a.Organization, a.Subject, id, "", "install", "ok")
	} else if err == nil {
		current, e := parseRelease([]byte(existing), false)
		if e != nil {
			return nil, e
		}
		if !reflect.DeepEqual(current, release) {
			if !importing || current.Version == release.Version {
				return nil, problem(409, "此配置已安装其他发行包，请核对版本号")
			}
			if pending != nil {
				prior, e := parseRelease([]byte(*pending), false)
				if e != nil {
					return nil, e
				}
				if !reflect.DeepEqual(prior, release) {
					return nil, problem(409, "已有待发布变更，请先发布或取消变更")
				}
			} else {
				if _, err = tx.ExecContext(ctx, "UPDATE server_apps SET pending_json=?,revision=revision+1 WHERE id=?", raw, id); err != nil {
					return nil, err
				}
				_, err = auditApp(ctx, tx, a.Organization, a.Subject, id, "", "stage/"+release.Version, "ok")
			}
			out["staged"] = true
		}
	}
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	out["instanceId"] = id
	if release.Artifact != nil {
		err = syncApp(ctx, id, nil)
	}
	return out, err
}
func revisionMatches(raw json.RawMessage, want int64) bool {
	var n *float64
	return json.Unmarshal(raw, &n) == nil && n != nil && *n == float64(want)
}
func (s control) releaseKeys(app installedApp, m marketRelease) (map[string]string, error) {
	var keys map[string]string
	var err error
	if app.secret != nil {
		keys, err = s.newAPI.store.Get("server-app", *app.secret)
		if err != nil {
			return nil, err
		}
	}
	missing := []string{}
	for _, field := range m.credentials() {
		if _, ok := keys[field.Key]; !ok && (field.Required == nil || *field.Required) {
			missing = append(missing, field.Label)
		}
	}
	if len(missing) > 0 {
		return nil, problem(409, "请先配置"+strings.Join(missing, "、"))
	}
	return keys, nil
}
func (m marketRelease) credentials() []marketCredential {
	if m.CredentialFields != nil {
		return *m.CredentialFields
	}
	if m.Artifact != nil && m.Adapter == "node/mcp-no-credentials" {
		return nil
	}
	return []marketCredential{{Key: "key", Label: "企业 Key"}}
}
func sameSnapshot(m marketRelease, raw *string) bool {
	if raw == nil {
		return false
	}
	other, err := parseRelease([]byte(*raw), false)
	return err == nil && reflect.DeepEqual(other, m)
}
func checkCatalogRelease(m marketRelease, app installedApp, c appCatalog) error {
	if m.Artifact != nil && strings.HasPrefix(m.Artifact.URL, "moss-upload:") || sameSnapshot(m, app.previous) {
		return nil
	}
	target, found := findRelease(c, m.ID, m.Version)
	if !found || !reflect.DeepEqual(target, m) {
		return problem(409, "待发布版本已撤回或发生变化")
	}
	return nil
}
func (s control) mutationCatalog(ctx context.Context, a *accessClaims, actor user, id, action string, f fields) (appCatalog, error) {
	var catalog appCatalog
	if action == "stage" {
		return s.market(ctx, false)
	}
	if action != "publish" {
		return catalog, nil
	}
	app, err := getInstalled(ctx, s.db, a.Organization, id)
	if errors.Is(err, sql.ErrNoRows) {
		return catalog, nil
	}
	if err != nil || app.pending == nil {
		return catalog, err
	}
	if err = appInstaller(a, actor); err != nil {
		return catalog, err
	}
	m, err := parseRelease([]byte(*app.pending), false)
	if err != nil {
		return catalog, err
	}
	uploaded := m.Artifact != nil && strings.HasPrefix(m.Artifact.URL, "moss-upload:")
	if !uploaded && !sameSnapshot(m, app.previous) {
		catalog, err = s.market(ctx, false)
		if err != nil {
			return catalog, err
		}
	}
	if m.Artifact != nil {
		if !revisionMatches(f["expectedRevision"], app.revision) {
			return catalog, problem(409, "实例已变化，请刷新后重试")
		}
		if _, err = s.releaseKeys(app, m); err != nil {
			return catalog, err
		}
		if err = checkCatalogRelease(m, app, catalog); err != nil {
			return catalog, err
		}
		err = syncApp(ctx, id, &app.revision)
	}
	return catalog, err
}

var appKeyValue = regexp.MustCompile("^[!-~]+$")

func (s control) configureApp(app installedApp, f fields, declared []marketCredential) (string, error) {
	var input fields
	if f["credentials"] == nil || string(f["credentials"]) == "null" {
		input = fields{"key": f["key"]}
	} else if json.Unmarshal(f["credentials"], &input) != nil || len(input) == 0 {
		return "", problem(400, "请输入密钥")
	}
	values := map[string]string{}
	if app.secret != nil {
		old, err := s.newAPI.store.Get("server-app", *app.secret)
		if err != nil {
			return "", err
		}
		for k, v := range old {
			values[k] = v
		}
	}
	for key := range input {
		v, ok := input.str(key)
		if !ok || !slices.ContainsFunc(declared, func(f marketCredential) bool { return f.Key == key }) || len(v) > 2048 || !appKeyValue.MatchString(v) {
			return "", problem(400, "密钥名称或格式无效")
		}
		values[key] = v
	}
	ref := uuid.NewString()
	return ref, s.newAPI.store.Update("server-app", ref, func(map[string]string) map[string]string { return values })
}
func (s control) mutateApp(ctx context.Context, a *accessClaims, actor user, id, verb string, f fields) (err error) {
	catalog, err := s.mutationCatalog(ctx, a, actor, id, verb, f)
	if err != nil {
		return err
	}
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	app, err := getInstalled(ctx, tx, a.Organization, id)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(404, "应用实例不存在")
	}
	if err != nil {
		return err
	}
	current, err := parseRelease([]byte(app.release), false)
	if err != nil {
		return err
	}
	var pending marketRelease
	if app.pending != nil {
		pending, err = parseRelease([]byte(*app.pending), false)
		if err != nil {
			return err
		}
	}
	if (f["expectedRevision"] != nil || slices.Contains([]string{"stage", "rollback", "discard", "audience", "tool-audience"}, verb) || verb == "publish" && app.pending != nil) && !revisionMatches(f["expectedRevision"], app.revision) {
		return problem(409, "实例已变化，请刷新后重试")
	}
	action := verb
	changed := false
	revoke := verb == "disable" || verb == "audience" || verb == "uninstall"
	var newRef string
	var oldRef *string
	committed := false
	defer func() {
		if newRef != "" && !committed {
			_ = s.newAPI.store.Update("server-app", newRef, func(map[string]string) map[string]string { return nil })
		}
	}()
	switch verb {
	case "audience", "tool-audience":
		tool := ""
		if verb == "tool-audience" {
			tool = stringField(f, "tool")
			if !slices.Contains(current.Tools, tool) && !slices.Contains(pending.Tools, tool) {
				return problem(400, "应用未声明此工具")
			}
			action += "/" + tool
		}
		err = saveAppAudience(ctx, tx, a.Organization, id, tool, f["audience"])
	case "stage", "rollback":
		var target marketRelease
		var found bool
		if verb == "stage" {
			target, found = findRelease(catalog, app.product, stringField(f, "version"))
		} else if app.previous != nil {
			target, err = parseRelease([]byte(*app.previous), false)
			if err != nil {
				return err
			}
			found = true
		}
		if !found {
			return problem(404, "目标发行版本不可用")
		}
		if target.Version == current.Version {
			return problem(409, "当前已使用此版本")
		}
		raw, e := canonicalJSON(target)
		if e != nil {
			return e
		}
		_, err = tx.ExecContext(ctx, "UPDATE server_apps SET pending_json=? WHERE id=?", raw, id)
		action += "/" + target.Version
	case "discard":
		_, err = tx.ExecContext(ctx, "UPDATE server_apps SET pending_json=NULL WHERE id=?", id)
	case "configure":
		fields := slices.Clone(current.credentials())
		if app.pending != nil {
			fields = append(fields, pending.credentials()...)
		}
		newRef, err = s.configureApp(app, f, fields)
		if err != nil {
			return err
		}
		oldRef = app.secret
		_, err = tx.ExecContext(ctx, "UPDATE server_apps SET secret_ref=? WHERE id=?", newRef, id)
	case "uninstall":
		changed = current.Artifact != nil
		oldRef = app.secret
		for _, tbl := range []string{"server_app_tool_audiences", "server_app_audiences"} {
			if _, err = tx.ExecContext(ctx, "DELETE FROM "+tbl+" WHERE instance_id=?", id); err != nil {
				return err
			}
		}
		_, err = tx.ExecContext(ctx, "DELETE FROM server_apps WHERE id=?", id)
	case "publish", "disable":
		state := "disabled"
		if verb == "publish" {
			state = "published"
			target := current
			if app.pending != nil {
				target = pending
				if err = appInstaller(a, actor); err != nil {
					return err
				}
			}
			if _, err = s.releaseKeys(app, target); err != nil {
				return err
			}
			if app.pending != nil {
				if err = checkCatalogRelease(pending, app, catalog); err != nil {
					return err
				}
				changed = current.Artifact != nil || pending.Artifact != nil
				revoke = true
				if _, err = tx.ExecContext(ctx, "UPDATE server_apps SET previous_json=release_json, release_json=pending_json,pending_json=NULL,generation=generation+1 WHERE id=?", id); err != nil {
					return err
				}
				action += "/" + current.Version + "/" + pending.Version
			}
		}
		_, err = tx.ExecContext(ctx, "UPDATE server_apps SET state=? WHERE id=?", state, id)
	default:
		return problem(404, "Not found")
	}
	if err != nil {
		return err
	}
	if revoke {
		if _, err = tx.ExecContext(ctx, "UPDATE server_app_bindings SET revoked=1 WHERE instance_id=?", id); err != nil {
			return err
		}
	}
	if verb != "uninstall" {
		if _, err = tx.ExecContext(ctx, "UPDATE server_apps SET revision=revision+1 WHERE id=?", id); err != nil {
			return err
		}
	}
	if _, err = auditApp(ctx, tx, a.Organization, a.Subject, id, "", action, "ok"); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	committed = true
	if oldRef != nil && *oldRef != "" {
		if err = s.newAPI.store.Update("server-app", *oldRef, func(map[string]string) map[string]string { return nil }); err != nil {
			return err
		}
	}
	if changed {
		return syncApp(ctx, id, nil)
	}
	return nil
}

func (s control) appChange(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(r.URL.Path, "/")
	verb := parts[len(parts)-1]
	a, u, err := s.appActor(r, true, verb)
	if err != nil {
		sendError(w, err)
		return
	}
	var result any = settingObject{"ok": true}
	if verb == "import" || verb == "install" {
		result, err = s.installApp(w, r, a, u, verb == "import")
	} else {
		limit := int64(8192)
		if verb == "configure" || verb == "audience" || verb == "tool-audience" {
			limit = 128 << 10
		}
		var f fields
		f, err = readLimitedObject(w, r, limit)
		if err == nil {
			err = s.mutateApp(r.Context(), a, u, r.PathValue("id"), verb, f)
		}
	}
	if err != nil {
		sendError(w, err)
		return
	}
	appJSON(w, 200, result)
}
