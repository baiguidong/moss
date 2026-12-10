package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

type control struct {
	im            *openIM
	db            *sql.DB
	c             config
	newAPI        *newAPI
	mail          *mailNotices
	transfers     *cloudTransfers
	shareSessions *shareSessions
}
type controlFunc func(http.ResponseWriter, *http.Request, *accessClaims) error

func (s control) authorized(required string, action controlFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token := bearer(r)
		var claims *accessClaims
		var err error
		if strings.HasPrefix(token, "moss_host_") {
			claims, err = authenticateHost(r, s.db, token)
		} else {
			claims, err = authenticate(r.Context(), s.db, token)
		}
		if err == nil && claims == nil {
			err = &apiError{401, "Unauthorized", false}
		}
		if err == nil && required != "" && !hasScope(claims.Scopes, required) {
			err = &apiError{403, "Missing scope: " + required, false}
		}
		if err == nil {
			err = action(w, r, claims)
		}
		if err != nil {
			sendError(w, err)
		}
	}
}

type department struct {
	ID         string  `json:"id"`
	OrgID      string  `json:"orgId"`
	Parent     *string `json:"parentId"`
	Name       string  `json:"name"`
	TokenLimit *int64  `json:"tokenLimit"`
	CreatedAt  int64   `json:"createdAt"`
	UpdatedAt  int64   `json:"updatedAt"`
	UserCount  int     `json:"userCount"`
}

func departments(ctx context.Context, db queryer, org string) ([]department, error) {
	rows, err := db.QueryContext(ctx, "SELECT id,org_id,name,parent_id,token_limit,created_at,updated_at FROM departments WHERE org_id=? ORDER BY created_at", org)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []department{}
	for rows.Next() {
		var d department
		if err := rows.Scan(&d.ID, &d.OrgID, &d.Name, &d.Parent, &d.TokenLimit, &d.CreatedAt, &d.UpdatedAt); err != nil {
			return nil, err
		}
		list = append(list, d)
	}
	return list, rows.Err()
}
func visibleDepartments(tree []department, actor user, claims *accessClaims) map[string]bool {
	if claims.Role == "admin" || slices.Contains(claims.SystemRoles, "admin") {
		return nil
	}
	result := map[string]bool{}
	if actor.DepartmentID == nil || !hasScope(claims.Scopes, "admin:users") {
		return result
	}
	children := map[string][]string{}
	for _, item := range tree {
		if item.Parent != nil {
			children[*item.Parent] = append(children[*item.Parent], item.ID)
		}
	}
	queue := []string{*actor.DepartmentID}
	for len(queue) > 0 {
		id := queue[len(queue)-1]
		queue = queue[:len(queue)-1]
		if result[id] {
			continue
		}
		result[id] = true
		queue = append(queue, children[id]...)
	}
	return result
}
func (s control) directory(w http.ResponseWriter, r *http.Request, claims *accessClaims) error {
	ctx := r.Context()
	public := r.URL.Path == "/api/v1/directory"
	tree, err := departments(ctx, s.db, claims.Organization)
	if err != nil {
		return err
	}
	var visible map[string]bool
	if !public {
		actor, _, err := identity(ctx, s.db, claims.Subject, claims.Organization)
		if err != nil {
			return err
		}
		visible = visibleDepartments(tree, actor, claims)
	}
	rows, err := s.db.QueryContext(ctx, "SELECT id,department_id,status FROM users WHERE org_id=? AND deleted_at IS NULL ORDER BY created_at", claims.Organization)
	if err != nil {
		return err
	}
	ids := []string{}
	counts := map[string]int{}
	for rows.Next() {
		var id, status string
		var dep *string
		if err := rows.Scan(&id, &dep, &status); err != nil {
			rows.Close()
			return err
		}
		if public && status != "active" || visible != nil && (dep == nil || !visible[*dep]) {
			continue
		}
		if dep != nil {
			counts[*dep]++
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()
	result := map[string]any{}
	if r.URL.Path != "/api/v1/users" {
		allowed := []department{}
		for _, d := range tree {
			if visible == nil || visible[d.ID] {
				d.UserCount = counts[d.ID]
				allowed = append(allowed, d)
			}
		}
		result["departments"] = allowed
	}
	if r.URL.Path != "/api/v1/departments" {
		users := []any{}
		for _, id := range ids {
			u, _, err := identity(ctx, s.db, id, claims.Organization)
			if errors.Is(err, sql.ErrNoRows) {
				continue
			}
			if err != nil {
				return err
			}
			if public {
				users = append(users, map[string]any{"id": u.ID, "name": u.Name, "email": u.Email, "departmentId": u.DepartmentID, "status": u.Status})
			} else {
				users = append(users, u)
			}
		}
		result["users"] = users
	}
	writeJSON(w, 200, result)
	return nil
}

type roleDefinition struct {
	role
	OrgID         string   `json:"orgId"`
	Description   string   `json:"description"`
	CreatedAt     int64    `json:"createdAt"`
	UpdatedAt     int64    `json:"updatedAt"`
	AssignedCount int      `json:"assignedCount"`
	Permissions   []string `json:"permissions"`
}

func roleDefinitions(ctx context.Context, db queryer, org string) ([]roleDefinition, error) {
	rows, err := db.QueryContext(ctx, `SELECT r.id,r.name,r.system_key,r.is_builtin,r.org_id,r.description,r.created_at,r.updated_at,(SELECT COUNT(*) FROM user_roles ur WHERE ur.role_id=r.id) FROM roles r WHERE r.org_id=? ORDER BY r.is_builtin DESC,r.created_at`, org)
	if err != nil {
		return nil, err
	}
	list := []roleDefinition{}
	for rows.Next() {
		var v roleDefinition
		if err := rows.Scan(&v.ID, &v.Name, &v.SystemKey, &v.Builtin, &v.OrgID, &v.Description, &v.CreatedAt, &v.UpdatedAt, &v.AssignedCount); err != nil {
			rows.Close()
			return nil, err
		}
		list = append(list, v)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	for i := range list {
		perms, err := db.QueryContext(ctx, "SELECT permission FROM role_permissions WHERE role_id=? ORDER BY permission", list[i].ID)
		if err != nil {
			return nil, err
		}
		list[i].Permissions = []string{}
		for perms.Next() {
			var p string
			if err := perms.Scan(&p); err != nil {
				perms.Close()
				return nil, err
			}
			list[i].Permissions = append(list[i].Permissions, p)
		}
		if err := perms.Err(); err != nil {
			perms.Close()
			return nil, err
		}
		perms.Close()
	}
	return list, nil
}

func (s control) roles(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	list, err := roleDefinitions(r.Context(), s.db, a.Organization)
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]any{"roles": list})
	return nil
}

func (s control) workers(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	u, _, err := identity(r.Context(), s.db, a.Subject, a.Organization)
	if err != nil {
		return err
	}
	if !hasScope(u.Scopes, "admin:settings") {
		return &apiError{403, "Missing current scope: admin:settings", false}
	}
	var first string
	if err := s.db.QueryRowContext(r.Context(), "SELECT id FROM organizations ORDER BY created_at LIMIT 1").Scan(&first); err != nil {
		return err
	}
	if first != a.Organization {
		return &apiError{403, "Installation administrator required", false}
	}
	path := "/workers"
	var body io.Reader
	if strings.HasSuffix(r.URL.Path, "/tickets") {
		path += "/tickets"
	} else if r.Method != "GET" {
		fields, err := readObject(w, r)
		if err != nil {
			return err
		}
		if fields == nil {
			fields = map[string]json.RawMessage{}
		}
		raw, err := json.Marshal(fields)
		if err != nil {
			return err
		}
		body = bytes.NewReader(raw)
	}
	status, payload, err := workerRequest(r.Context(), r.Method, path, body)
	if err != nil {
		return err
	}
	noStore(w)
	writeJSON(w, status, payload)
	return nil
}

func workerRequest(ctx context.Context, method, path string, body io.Reader) (int, json.RawMessage, error) {
	socket := os.Getenv("MOSS_WORKER_ADMIN_SOCKET")
	if socket == "" {
		return 503, json.RawMessage(`{"error":"云电脑节点管理未启用"}`), nil
	}
	tr := &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		var d net.Dialer
		return d.DialContext(ctx, "unix", socket)
	}}
	defer tr.CloseIdleConnections()
	client := http.Client{Transport: tr, Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	request, err := http.NewRequestWithContext(ctx, method, "http://worker"+path, body)
	if err != nil {
		return 0, nil, err
	}
	request.Header.Set("Content-Type", "application/json")
	res, err := client.Do(request)
	if err != nil {
		return 503, json.RawMessage(`{"error":"云电脑网关暂时离线"}`), nil
	}
	defer res.Body.Close()
	var payload json.RawMessage
	if err := json.NewDecoder(res.Body).Decode(&payload); err != nil {
		return 0, nil, err
	}
	return res.StatusCode, payload, nil
}
func (s control) capabilities(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	var settings struct {
		ResourceControl struct{ EnforceServerManagedSkillsExperts bool }
	}
	raw, err := os.ReadFile(filepath.Join(s.c.home, "settings.json"))
	if err == nil {
		_ = json.Unmarshal(raw, &settings)
	}
	noStore(w)
	writeJSON(w, 200, map[string]any{"client_data": nil, "additional_model_options": []string{}, "capabilities": map[string]any{
		"control_plane": map[string]int{"version": 1}, "server_execution": false, "cloud_computer": map[string]any{"version": 1, "path": "/"},
		"cloud_storage": map[string]any{"version": 1, "enabled": s.c.CloudStorage.Enabled}, "agent_mail": map[string]int{"version": 1},
		"ragflow": map[string]any{"version": 1, "enabled": s.c.Ragflow.Enabled}, "resource_control": map[string]bool{"enabled": settings.ResourceControl.EnforceServerManagedSkillsExperts},
	}})
	return nil
}
func (s control) register(mux *http.ServeMux) {
	for _, route := range []string{"GET /api/v1/usage", "GET /api/v1/users/{id}/usage"} {
		mux.HandleFunc(route, s.authorized("", s.usage))
	}
	for _, route := range []string{"GET /api/v1/model-access", "GET /api/v1/model-usage"} {
		mux.HandleFunc(route, s.authorized("", s.modelRoute))
	}
	mux.HandleFunc("/api/v1/agent-mail/", s.authorized("", s.mailRoute))
	mux.HandleFunc("/s/", s.publicShare)
	for _, route := range []string{"POST /api/v1/session-shares", "DELETE /api/v1/session-shares/{id}"} {
		mux.HandleFunc(route, s.authorized("sessions:list", s.sessionShareManagement))
	}
	for _, route := range []string{"GET /api/v1/cloud-storage/shares", "POST /api/v1/cloud-storage/shares", "DELETE /api/v1/cloud-storage/shares/{id}"} {
		mux.HandleFunc(route, s.authorized("", s.shareManagement))
	}
	mux.HandleFunc("/api/v1/cloud-storage/", s.authorized("", s.cloudRoute))
	for _, route := range []string{"GET /api/v1/users/{id}/balance", "POST /api/v1/users/{id}/recharge"} {
		mux.HandleFunc(route, s.authorized("admin:users", s.modelAccount))
	}
	mux.HandleFunc("POST /api/v1/settings/models", s.authorized("admin:settings", s.modelCatalog))
	mux.HandleFunc("GET /api/v1/webui/snapshot-policy", s.authorized("", s.systemSettings))
	mux.HandleFunc("GET /api/v1/settings/system", s.authorized("admin:settings", s.systemSettings))
	mux.HandleFunc("PATCH /api/v1/settings/system", s.authorized("admin:settings", s.systemSettings))
	mux.HandleFunc("POST /api/v1/integrations/ragflow/resolve", s.authorized("", s.ragRoute))
	mux.HandleFunc("GET /api/v1/integrations/ragflow/status", s.authorized("admin:users", s.ragRoute))
	mux.HandleFunc("GET /api/v1/users/{id}/ragflow", s.authorized("admin:users", s.ragRoute))
	for _, action := range []string{"provision", "credentials", "password", "api-key"} {
		mux.HandleFunc("POST /api/v1/users/{id}/ragflow/"+action, s.authorized("admin:users", func(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
			r.SetPathValue("action", action)
			return s.ragRoute(w, r, a)
		}))
	}
	for _, route := range []string{"GET /api/v1/archives/sessions", "GET /api/v1/archives/sessions/{session}", "GET /api/v1/archives/sessions/{session}/tasks"} {
		mux.HandleFunc(route, s.authorized("", s.archiveRoute))
	}
	mux.HandleFunc("GET /api/v1/users/{id}/sessions", s.authorized("admin:users", s.archiveRoute))
	for _, route := range []string{"GET /api/v1/profile/memory", "GET /api/v1/profile/memory/read"} {
		mux.HandleFunc(route, s.authorized("", s.profileMemory))
	}
	for _, route := range []string{"GET /api/v1/profile/skills", "PUT /api/v1/profile/skills"} {
		mux.HandleFunc(route, s.authorized("sessions:create", s.profileSkills))
	}
	for _, route := range []string{"GET /api/v1/server-apps", "GET /api/v1/admin/server-apps", "GET /api/v1/admin/server-apps/audience-options", "GET /api/v1/admin/server-apps/market", "GET /api/v1/admin/server-apps/{id}/versions"} {
		mux.HandleFunc(route, s.appDirectory)
	}
	for _, verb := range []string{"configure", "publish", "disable", "uninstall", "stage", "rollback", "discard", "audience", "tool-audience"} {
		mux.HandleFunc("POST /api/v1/admin/server-apps/{id}/"+verb, s.appChange)
	}
	for _, verb := range []string{"install", "import"} {
		mux.HandleFunc("POST /api/v1/admin/server-apps/"+verb, s.appChange)
	}
	for _, route := range []string{"GET /api/v1/admin/server-apps/audit", "POST /api/v1/admin/server-apps/{id}/preview", "POST /api/v1/admin/server-apps/{id}/repair", "GET /api/v1/admin/server-apps/{id}/runtime"} {
		mux.HandleFunc(route, s.appOperation)
	}
	for _, route := range []string{"/api/v1/traces", "/api/v1/traces/settings", "/api/v1/sessions/{session}/trace", "/api/v1/sessions/{session}/trace/revision", "/api/v1/sessions/{session}/trace/calls/{call}"} {
		mux.HandleFunc(route, s.authorized("", s.traceRoute))
	}
	mux.HandleFunc("/api/v1/managed-resources/", s.authorized("", s.managedRoute))
	s.registerOrganization(mux)
	s.registerHosts(mux)
	for _, route := range []string{"GET /api/v1/im/directory", "GET /api/v1/im/health", "POST /api/v1/im/session", "POST /api/v1/im/direct-session", "POST /api/v1/im/group-session"} {
		mux.HandleFunc(route, s.authorized("", s.imRoute))
	}
	mux.HandleFunc("POST /api/v1/im/openim-callback/{secret}/{command}", s.imCallback)
	mux.HandleFunc("GET /api/v1/users", s.authorized("admin:users", s.directory))
	mux.HandleFunc("GET /api/v1/roles", s.authorized("admin:users", s.roles))
	mux.HandleFunc("GET /api/v1/permissions", s.authorized("admin:users", func(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
		raw, err := schemas.ReadFile("schema/permissions.json")
		if err != nil {
			return err
		}
		writeJSON(w, 200, map[string]any{"permissions": json.RawMessage(raw)})
		return nil
	}))
	mux.HandleFunc("GET /api/v1/departments", s.authorized("admin:users", s.directory))
	mux.HandleFunc("GET /api/v1/directory", s.authorized("directory:read", s.directory))
	for _, route := range []string{"GET /api/v1/admin/cloud-workers", "POST /api/v1/admin/cloud-workers", "PATCH /api/v1/admin/cloud-workers", "POST /api/v1/admin/cloud-workers/tickets"} {
		mux.HandleFunc(route, s.authorized("admin:settings", s.workers))
	}
	mux.HandleFunc("GET /api/v1/bootstrap", s.authorized("", s.capabilities))
	mux.HandleFunc("GET /api/v1/settings/remote-managed", s.authorized("", func(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
		writeJSON(w, 200, map[string]any{"uuid": a.Organization + ":default", "checksum": fmt.Sprintf("sha256:%s", tokenHash("{}")), "settings": map[string]any{}})
		return nil
	}))
	mux.HandleFunc("GET /api/v1/policy-limits", s.authorized("", func(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
		writeJSON(w, 200, map[string]any{"restrictions": map[string]any{}})
		return nil
	}))
	retired := s.authorized("", func(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
		writeJSON(w, 410, map[string]string{"code": "SERVER_EXECUTION_RETIRED", "error": "服务端会话已退役，请连接自己的云电脑或使用此电脑。"})
		return nil
	})
	for _, route := range []string{"/api/v1/sessions", "/api/v1/sessions/", "/api/v1/cron/"} {
		mux.HandleFunc(route, retired)
	}
}
