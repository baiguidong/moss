package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"slices"
	"strings"
	"time"
	"unicode/utf16"

	"github.com/google/uuid"
	"moss/server/credentials"
)

type appRelease struct {
	Adapter          string
	Artifact         *struct{ SHA256 string }
	Tools, Prompts   []string
	Skills           []struct{ URI string }
	Tool, Prompt     string
	Skill            *struct{ URI string }
	CredentialFields []struct {
		Key, Label string
		Required   *bool
	}
}
type appInstance struct {
	generation     int64
	state          string
	policy, secret *string
	release        appRelease
}

func loadApp(ctx context.Context, q queryer, org, id string) (appInstance, error) {
	var app appInstance
	var raw string
	err := q.QueryRowContext(ctx, `SELECT a.state,a.generation,p.policy,a.secret_ref,a.release_json FROM server_apps a LEFT JOIN server_app_audiences p ON p.instance_id=a.id WHERE a.org_id=? AND a.id=?`, org, id).Scan(&app.state, &app.generation, &app.policy, &app.secret, &raw)
	if err != nil {
		return app, err
	}
	if err = json.Unmarshal([]byte(raw), &app.release); err != nil {
		return app, err
	}
	r := &app.release
	if r.Tools == nil && r.Tool != "" && r.Skill != nil {
		r.Tools = []string{r.Tool}
		r.Prompts = []string{r.Prompt}
		r.Skills = []struct{ URI string }{*r.Skill}
	}
	return app, nil
}
func permits(policy *string, u user) (bool, error) {
	if policy == nil {
		return true, nil
	}
	var p struct {
		Mode                      string
		Users, Departments, Roles []string
	}
	if err := json.Unmarshal([]byte(*policy), &p); err != nil {
		return false, err
	}
	switch p.Mode {
	case "all":
		return true, nil
	case "selected":
		for _, id := range u.RoleIDs {
			if slices.Contains(p.Roles, id) {
				return true, nil
			}
		}
		return slices.Contains(p.Users, u.ID) || u.DepartmentID != nil && slices.Contains(p.Departments, *u.DepartmentID), nil
	default:
		return false, errors.New("invalid audience")
	}
}
func hasScope(scopes []string, scope string) bool {
	group, _, _ := strings.Cut(scope, ":")
	return slices.Contains(scopes, "*") || slices.Contains(scopes, scope) || slices.Contains(scopes, group+":*")
}
func appBindingHash(ctx context.Context, q queryer, token string) (string, error) {
	secret, issuer, err := signingConfig(ctx, q)
	if err != nil {
		return "", err
	}
	msg := credentials.StringArray("server-app-binding", issuer, token)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(msg))
	return hex.EncodeToString(mac.Sum(nil)), nil
}
func auditApp(ctx context.Context, tx *sql.Tx, org, user, instance, session, op, result string) (string, error) {
	id := uuid.NewString()
	_, err := tx.ExecContext(ctx, "INSERT INTO server_app_audit VALUES (?,?,?,?,?,?,?,?)", id, org, user, instance, session, op, result, time.Now().UnixMilli())
	return id, err
}
func appJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func bindingHandler(db *sql.DB, c config) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		token := bearer(r)
		claims, err := authenticate(ctx, db, token)
		if err != nil {
			sendError(w, err)
			return
		}
		if claims == nil {
			sendError(w, &apiError{401, "请登录 Moss", false})
			return
		}
		fields, err := readLimitedObject(w, r, 8192)
		if err != nil {
			sendError(w, err)
			return
		}
		tx, err := beginWrite(ctx, db, c.Database.Driver)
		if err != nil {
			sendError(w, err)
			return
		}
		defer tx.Rollback()
		u, _, err := identity(ctx, tx, claims.Subject, claims.Organization)
		if err != nil {
			sendError(w, err)
			return
		}
		if u.Status != "active" || !hasScope(claims.Scopes, "sessions:create") || !hasScope(u.Scopes, "sessions:create") {
			sendError(w, &apiError{403, "Missing current scope: sessions:create", false})
			return
		}
		var response any
		if r.Method == "DELETE" {
			hash, err := appBindingHash(ctx, tx, stringField(fields, "token"))
			if err != nil {
				sendError(w, err)
				return
			}
			if _, err = tx.ExecContext(ctx, "UPDATE server_app_bindings SET revoked=1 WHERE token_hash=? AND user_id=? AND org_id=?", hash, u.ID, u.OrgID); err != nil {
				sendError(w, err)
				return
			}
			response = map[string]bool{"ok": true}
		} else {
			response, err = bindApp(ctx, tx, u, claims.Expires*1000, fields)
			if err != nil {
				sendError(w, err)
				return
			}
		}
		if err = tx.Commit(); err != nil {
			sendError(w, err)
			return
		}
		appJSON(w, 200, response)
	}
}
func bindApp(ctx context.Context, tx *sql.Tx, u user, tokenExpires int64, fields map[string]json.RawMessage) (any, error) {
	session := stringField(fields, "sessionId")
	id := stringField(fields, "instanceId")
	if session == "" || len(utf16.Encode([]rune(session))) > 128 {
		return nil, &apiError{400, "会话标识无效", false}
	}
	app, err := loadApp(ctx, tx, u.OrgID, id)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	permitted, err := permits(app.policy, u)
	if err != nil {
		return nil, err
	}
	if app.state != "published" || !permitted {
		return nil, &apiError{403, "无权使用企业应用", false}
	}
	generation := int64(1)
	raw := fields["generation"]
	if len(raw) > 0 && string(raw) != "null" {
		if json.Unmarshal(raw, &generation) != nil {
			return nil, &apiError{409, "应用版本已变化，请重新选择", false}
		}
	}
	if generation != app.generation {
		return nil, &apiError{409, "应用版本已变化，请重新选择", false}
	}
	now := time.Now().UnixMilli()
	if _, err := tx.ExecContext(ctx, "DELETE FROM server_app_bindings WHERE expires_at<=?", now); err != nil {
		return nil, err
	}
	var active int
	if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM server_app_bindings").Scan(&active); err != nil {
		return nil, err
	}
	if active >= 20000 {
		return nil, &apiError{429, "企业应用并发绑定已达上限", false}
	}
	rawToken := make([]byte, 32)
	rand.Read(rawToken)
	token := base64.RawURLEncoding.EncodeToString(rawToken)
	hash, err := appBindingHash(ctx, tx, token)
	if err != nil {
		return nil, err
	}
	expires := min(tokenExpires, now+900000)
	_, err = tx.ExecContext(ctx, "INSERT INTO server_app_bindings (token_hash,org_id,user_id,instance_id,session_ref,generation,expires_at) VALUES (?,?,?,?,?,?,?)", hash, u.OrgID, u.ID, id, session, generation, expires)
	return map[string]any{"token": token, "expires": expires, "path": "/api/v1/server-apps/" + id + "/mcp"}, err
}
func appCredentials(c config, app appInstance) (map[string]string, error) {
	saved := map[string]string{}
	if app.secret != nil {
		home, err := os.UserHomeDir()
		if err != nil {
			return nil, err
		}
		store := credentials.Store{Root: c.Storage.RootDir, Home: home}
		saved, err = store.Get("server-app", *app.secret)
		if err != nil {
			return nil, err
		}
	}
	fields := app.release.CredentialFields
	if fields == nil {
		if app.release.Artifact != nil && app.release.Adapter == "node/mcp-no-credentials" {
			return map[string]string{}, nil
		}
		if _, ok := saved["key"]; !ok {
			return nil, &apiError{409, "请先配置企业 Key", false}
		}
		return map[string]string{"key": saved["key"]}, nil
	}
	out := map[string]string{}
	missing := []string{}
	for _, field := range fields {
		value, ok := saved[field.Key]
		if !ok && (field.Required == nil || *field.Required) {
			missing = append(missing, field.Label)
		}
		if value != "" {
			out[field.Key] = value
		}
	}
	if len(missing) > 0 {
		return nil, &apiError{409, "请先配置" + strings.Join(missing, "、"), false}
	}
	return out, nil
}
func authorizeApp(ctx context.Context, tx *sql.Tx, c config, f map[string]json.RawMessage) (any, error) {
	hash, err := appBindingHash(ctx, tx, stringField(f, "token"))
	if err != nil {
		return nil, err
	}
	instance := stringField(f, "instance")
	var org, id, session string
	var generation, expires int64
	var revoked bool
	err = tx.QueryRowContext(ctx, "SELECT org_id,user_id,session_ref,generation,expires_at,revoked FROM server_app_bindings WHERE token_hash=? AND instance_id=?", hash, instance).Scan(&org, &id, &session, &generation, &expires, &revoked)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if err != nil || expires <= time.Now().UnixMilli() {
		return nil, &apiError{401, "会话绑定无效或已过期", false}
	}
	deny := func(op string, reason *apiError) (any, error) {
		_, err := auditApp(ctx, tx, org, id, instance, session, op, "denied")
		if err != nil {
			return nil, err
		}
		return nil, reason
	}
	u, _, err := identity(ctx, tx, id, org)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if u.Status != "active" {
		return deny("mcp", &apiError{401, "员工账号已失效", false})
	}
	if !hasScope(u.Scopes, "sessions:create") {
		return deny("mcp", &apiError{403, "员工会话权限已撤销", false})
	}
	app, err := loadApp(ctx, tx, org, instance)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	allowed, err := permits(app.policy, u)
	if err != nil {
		return nil, err
	}
	if revoked || app.state != "published" || app.generation != generation || !allowed {
		return deny("mcp", &apiError{403, "企业应用授权已变化，请重新选择", false})
	}
	method, name := stringField(f, "method"), stringField(f, "name")
	uris := []string{}
	for _, s := range app.release.Skills {
		uris = append(uris, s.URI)
	}
	switch method {
	case "initialize", "notifications/initialized", "ping", "tools/list", "prompts/list", "resources/list", "notifications/cancelled":
		allowed = true
	case "tools/call":
		allowed = slices.Contains(app.release.Tools, name)
	case "prompts/get":
		allowed = slices.Contains(app.release.Prompts, name)
	case "resources/read":
		allowed = slices.Contains(uris, stringField(f, "uri"))
	default:
		allowed = false
	}
	if !allowed {
		return deny("unsupported-method-or-capability", &apiError{403, "应用没有发布该能力", false})
	}
	op := method
	if method == "tools/call" {
		op += "/" + name
		var policy *string
		err := tx.QueryRowContext(ctx, "SELECT policy FROM server_app_tool_audiences WHERE instance_id=? AND tool_name=?", instance, name).Scan(&policy)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return nil, err
		}
		allowed, err := permits(policy, u)
		if err != nil {
			return nil, err
		}
		if !allowed {
			_, err = auditApp(ctx, tx, org, id, instance, session, op, "denied")
			if err != nil {
				return nil, err
			}
			return map[string]string{"code": "tool_access_denied"}, &apiError{403, "tool_access_denied", false}
		}
	}
	values, err := appCredentials(c, app)
	if err != nil {
		return nil, err
	}
	audit, err := auditApp(ctx, tx, org, id, instance, session, op, "started")
	if err != nil {
		return nil, err
	}
	result := map[string]any{"auditId": audit, "org": org, "user": id, "key": values["key"], "credentials": map[string]string{}, "adapter": app.release.Adapter, "tools": app.release.Tools, "prompts": app.release.Prompts, "skillUris": uris}
	if app.release.CredentialFields != nil {
		result["credentials"] = values
	}
	if app.release.Artifact != nil {
		result["packageDigest"] = app.release.Artifact.SHA256
	}
	return result, nil
}
func appControl(db *sql.DB, c config) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		key := os.Getenv("MOSS_SERVER_APP_GATEWAY_SECRET")
		supplied := sha256.Sum256([]byte(bearer(r)))
		expected := sha256.Sum256([]byte(key))
		if r.Method != "POST" || key == "" || subtle.ConstantTimeCompare(supplied[:], expected[:]) != 1 {
			sendError(w, &apiError{403, "需要企业网关身份", false})
			return
		}
		f, err := readLimitedObject(w, r, 8192)
		if err != nil {
			sendError(w, err)
			return
		}
		ctx := r.Context()
		switch r.URL.Path {
		case "/internal/server-apps/authorize":
			tx, err := beginWrite(ctx, db, c.Database.Driver)
			if err != nil {
				sendError(w, err)
				return
			}
			defer tx.Rollback()
			result, err := authorizeApp(ctx, tx, c, f)
			var refusal *apiError
			if err != nil && !errors.As(err, &refusal) {
				sendError(w, err)
				return
			}
			if err := tx.Commit(); err != nil {
				sendError(w, err)
				return
			}
			if refusal != nil {
				if result != nil {
					appJSON(w, refusal.status, result)
				} else {
					sendError(w, refusal)
				}
				return
			}
			appJSON(w, 200, result)
		case "/internal/server-apps/finish":
			outcome := stringField(f, "outcome")
			if !slices.Contains([]string{"ok", "error", "unknown"}, outcome) {
				sendError(w, &apiError{400, "无效审计结果", false})
				return
			}
			if _, err := db.ExecContext(ctx, "UPDATE server_app_audit SET outcome=? WHERE id=? AND outcome='started'", outcome, stringField(f, "auditId")); err != nil {
				sendError(w, err)
				return
			}
			appJSON(w, 200, map[string]bool{"ok": true})
		case "/internal/server-apps/runtime-plan":
			apps, err := appRuntimePlan(ctx, db)
			if err != nil {
				sendError(w, err)
				return
			}
			appJSON(w, 200, map[string]any{"apps": apps})
		default:
			sendError(w, &apiError{404, "Not found", false})
		}
	}
}
func appRuntimePlan(ctx context.Context, db *sql.DB) ([]map[string]any, error) {
	rows, err := db.QueryContext(ctx, "SELECT id,revision,release_json,pending_json FROM server_apps")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	apps := []map[string]any{}
	for rows.Next() {
		var id, current string
		var revision int64
		var pending *string
		if err := rows.Scan(&id, &revision, &current, &pending); err != nil {
			return nil, err
		}
		var release struct{ Artifact json.RawMessage }
		if err := json.Unmarshal([]byte(current), &release); err != nil {
			return nil, err
		}
		if len(release.Artifact) == 0 {
			continue
		}
		entry := map[string]any{"id": id, "revision": revision, "artifact": release.Artifact}
		if pending != nil {
			release.Artifact = nil
			if err := json.Unmarshal([]byte(*pending), &release); err != nil {
				return nil, err
			}
			if len(release.Artifact) > 0 {
				entry["pending"] = release.Artifact
			}
		}
		apps = append(apps, entry)
	}
	return apps, rows.Err()
}
