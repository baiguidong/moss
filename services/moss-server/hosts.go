package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf16"
)

var hostIdentifier = regexp.MustCompile("^[A-Za-z0-9:_-]{1,128}$")

type hostAccess struct {
	Allowed bool    `json:"allowed"`
	Reason  *string `json:"reason"`
}

func readHostAccess(ctx context.Context, q queryer, id, org string) (hostAccess, error) {
	var revoked bool
	var status string
	var deleted *int64
	err := q.QueryRowContext(ctx, `SELECT COALESCE(a.revoked,0),u.status,u.deleted_at FROM hosts h JOIN users u ON u.id=h.user_id AND u.org_id=h.org_id LEFT JOIN host_access a ON a.host_id=h.id WHERE h.id=? AND h.org_id=?`, id, org).Scan(&revoked, &status, &deleted)
	if errors.Is(err, sql.ErrNoRows) {
		return hostAccess{Allowed: true}, nil
	}
	if err != nil {
		return hostAccess{}, err
	}
	return accessState(status, deleted, revoked), nil
}

func accessState(status string, deleted *int64, revoked bool) hostAccess {
	reason := ""
	if status != "active" || deleted != nil {
		reason = "账号已停用"
	} else if revoked {
		reason = "电脑已被撤销"
	}
	if reason != "" {
		return hostAccess{Reason: &reason}
	}
	return hostAccess{Allowed: true}
}

func authenticateHost(r *http.Request, q queryer, token string) (*accessClaims, error) {
	path := r.URL.Path
	var id, user, org string
	err := q.QueryRowContext(r.Context(), `SELECT h.id,h.user_id,h.org_id FROM host_credentials c JOIN hosts h ON c.host_id=h.id JOIN users u ON u.id=h.user_id AND u.org_id=h.org_id WHERE c.token_hash=?`, tokenHash(token)).Scan(&id, &user, &org)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if path != "/api/v1/hosts/heartbeat" {
		access, err := readHostAccess(r.Context(), q, id, org)
		if err != nil || !access.Allowed {
			return nil, err
		}
	}
	base := "/api/v1/hosts/" + id + "/"
	claims := &accessClaims{Subject: user, Organization: org, KeyID: id, Role: "host"}
	switch {
	case path == "/api/v1/bootstrap", strings.HasPrefix(path, "/api/v1/agent-mail/"):
		claims.Scopes = []string{"agent-mail:send", "agent-mail:receive"}
	case r.Method == "POST" && (path == "/api/v1/hosts/heartbeat" || path == base+"usage" || strings.HasPrefix(path, base+"commands/")):
		claims.Scopes = []string{"hosts:report"}
	default:
		return nil, nil
	}
	return claims, nil
}

func currentScope(ctx context.Context, q queryer, a *accessClaims, scope string) error {
	if a.Role == "host" {
		return problem(401, "Login is no longer valid")
	}
	if !hasScope(a.Scopes, scope) {
		return problem(403, "Missing scope: "+scope)
	}
	u, _, err := identity(ctx, q, a.Subject, a.Organization)
	if errors.Is(err, sql.ErrNoRows) || err == nil && u.Status != "active" {
		return problem(401, "Login is no longer valid")
	}
	if err != nil {
		return err
	}
	if !hasScope(u.Scopes, scope) {
		return problem(403, "Missing current scope: "+scope)
	}
	return nil
}

type hostTarget struct {
	ID, Owner string
	LastSeen  int64
}

func targetHost(ctx context.Context, q queryer, a *accessClaims, id string) (hostTarget, error) {
	h := hostTarget{ID: id}
	if !hostIdentifier.MatchString(id) {
		return h, problem(400, "Invalid identifier")
	}
	err := q.QueryRowContext(ctx, "SELECT user_id,last_seen FROM hosts WHERE id=? AND org_id=?", id, a.Organization).Scan(&h.Owner, &h.LastSeen)
	if errors.Is(err, sql.ErrNoRows) {
		return h, problem(404, "Host not found")
	}
	if err != nil || h.Owner == a.Subject {
		return h, err
	}
	if !hasScope(a.Scopes, "admin:users") {
		return h, problem(404, "Host not found")
	}
	u, _, err := identity(ctx, q, h.Owner, a.Organization)
	if errors.Is(err, sql.ErrNoRows) {
		return h, problem(404, "Host not found")
	}
	if err != nil {
		return h, err
	}
	actor, _, err := identity(ctx, q, a.Subject, a.Organization)
	if err != nil {
		return h, err
	}
	tree, err := departments(ctx, q, a.Organization)
	if err != nil {
		return h, err
	}
	if !visibleUser(visibleDepartments(tree, actor, a), u.DepartmentID) {
		return h, problem(404, "Host not found")
	}
	return h, nil
}

func hostMailbox(ctx context.Context, q queryer, org, user string) (string, error) {
	var id string
	err := q.QueryRowContext(ctx, "SELECT host_id FROM host_mailboxes WHERE org_id=? AND user_id=?", org, user).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return id, err
}

func hostScope(a *accessClaims, h hostTarget, own string) string {
	if h.Owner == a.Subject {
		return own
	}
	return "admin:users"
}

func changeHostAccess(ctx context.Context, tx *sql.Tx, a *accessClaims, h hostTarget, f fields) (any, error) {
	if err := currentScope(ctx, tx, a, "admin:users"); err != nil {
		return nil, err
	}
	raw := string(f["revoked"])
	if raw != "true" && raw != "false" {
		return nil, problem(400, "Invalid access state")
	}
	now := time.Now().UnixMilli()
	if _, err := tx.ExecContext(ctx, "DELETE FROM host_access WHERE host_id=?", h.ID); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO host_access(host_id,revoked,actor_id,updated_at) VALUES(?,?,?,?)", h.ID, raw == "true", a.Subject, now); err != nil {
		return nil, err
	}
	if raw == "true" {
		if _, err := tx.ExecContext(ctx, "UPDATE host_commands SET state='failed',result_json=?,updated_at=? WHERE host_id=? AND state IN ('pending','running')", `{"error":"电脑已被撤销，请核查此前执行结果。"}`, now, h.ID); err != nil {
			return nil, err
		}
	}
	return readHostAccess(ctx, tx, h.ID, a.Organization)
}

func assignMailbox(ctx context.Context, tx *sql.Tx, a *accessClaims, h hostTarget, f fields) (any, error) {
	if err := currentScope(ctx, tx, a, hostScope(a, h, "agent-mail:receive")); err != nil {
		return nil, err
	}
	assigned := string(f["assigned"])
	if assigned != "true" && assigned != "false" {
		return nil, problem(400, "Invalid assignment")
	}
	next := ""
	if assigned == "true" {
		access, err := readHostAccess(ctx, tx, h.ID, a.Organization)
		if err != nil {
			return nil, err
		}
		if !access.Allowed {
			return nil, problem(403, "电脑已停用")
		}
		next = h.ID
	}
	current, err := hostMailbox(ctx, tx, a.Organization, h.Owner)
	if err != nil {
		return nil, err
	}
	ok := map[string]bool{"ok": true}
	if current == next {
		return ok, nil
	}
	busy, err := countRows(ctx, tx, "SELECT COUNT(*) FROM agent_mail_messages WHERE org_id=? AND to_user_id=? AND status IN ('leased','accepted','running')", a.Organization, h.Owner)
	if err != nil {
		return nil, err
	}
	if busy > 0 {
		return nil, problem(409, "邮箱仍有未完成的处理，请在原电脑完成后再切换。")
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM host_mailboxes WHERE org_id=? AND user_id=?", a.Organization, h.Owner); err != nil {
		return nil, err
	}
	if next != "" {
		if _, err := tx.ExecContext(ctx, "INSERT INTO host_mailboxes(org_id,user_id,host_id) VALUES(?,?,?)", a.Organization, h.Owner, next); err != nil {
			return nil, err
		}
	}
	_, err = tx.ExecContext(ctx, "DELETE FROM agent_mail_consumers WHERE org_id=? AND user_id=?", a.Organization, h.Owner)
	return ok, err
}

func archiveHost(ctx context.Context, tx *sql.Tx, a *accessClaims, h hostTarget) (any, error) {
	if err := currentScope(ctx, tx, a, hostScope(a, h, "sessions:create")); err != nil {
		return nil, err
	}
	now := time.Now().UnixMilli()
	if h.LastSeen > now-90000 {
		return nil, problem(409, "电脑仍在线，请离线后再移除记录。")
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM host_archives WHERE host_id=?", h.ID); err != nil {
		return nil, err
	}
	_, err := tx.ExecContext(ctx, "INSERT INTO host_archives(host_id,actor_id,archived_at) VALUES(?,?,?)", h.ID, a.Subject, now)
	return map[string]bool{"ok": true}, err
}

const commandColumns = "id,host_id,org_id,action,input_json,state,actor_id,created_at,expires_at,result_json"

type hostCommand struct {
	ID        string          `json:"id"`
	HostID    string          `json:"hostId"`
	OrgID     string          `json:"orgId"`
	LastSeen  int64           `json:"lastSeen"`
	Online    bool            `json:"online"`
	Action    string          `json:"action"`
	Input     json.RawMessage `json:"input"`
	State     string          `json:"state"`
	Actor     string          `json:"actorId"`
	CreatedAt int64           `json:"createdAt"`
	ExpiresAt int64           `json:"expiresAt"`
	Result    json.RawMessage `json:"result"`
}

func scanCommand(row interface{ Scan(...any) error }) (hostCommand, error) {
	var c hostCommand
	var raw string
	var result *string
	err := row.Scan(&c.ID, &c.HostID, &c.OrgID, &c.Action, &raw, &c.State, &c.Actor, &c.CreatedAt, &c.ExpiresAt, &result)
	c.Input = json.RawMessage(raw)
	if result != nil {
		c.Result = json.RawMessage(*result)
	}
	return c, err
}

func hostCommands(ctx context.Context, q queryer, id string, pending bool) ([]hostCommand, error) {
	query := "SELECT " + commandColumns + " FROM host_commands WHERE host_id=? ORDER BY created_at DESC LIMIT 100"
	if pending {
		query = "SELECT " + commandColumns + " FROM host_commands WHERE host_id=? AND state='pending' ORDER BY created_at LIMIT 10"
	}
	rows, err := q.QueryContext(ctx, query, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []hostCommand{}
	for rows.Next() {
		c, err := scanCommand(rows)
		if err != nil {
			return nil, err
		}
		result = append(result, c)
	}
	return result, rows.Err()
}

func hostIDField(f fields, key string) (string, error) {
	s, _ := f.str(key)
	if s == "" || len(utf16.Encode([]rune(s))) > 128 {
		return "", problem(400, "Invalid field")
	}
	if !hostIdentifier.MatchString(s) {
		return "", problem(400, "Invalid identifier")
	}
	return s, nil
}

func submitCommand(ctx context.Context, tx *sql.Tx, a *accessClaims, h hostTarget, f fields) (any, error) {
	if err := currentScope(ctx, tx, a, hostScope(a, h, "sessions:create")); err != nil {
		return nil, err
	}
	access, err := readHostAccess(ctx, tx, h.ID, a.Organization)
	if err != nil {
		return nil, err
	}
	if !access.Allowed {
		return nil, problem(403, "电脑已停用")
	}
	action, _ := f.str("action")
	if action == "" || len(utf16.Encode([]rune(action))) > 32 {
		return nil, problem(400, "Invalid field")
	}
	input := "{}"
	switch action {
	case "pause", "resume":
	case "cancel-session":
		var obj fields
		if json.Unmarshal(f["input"], &obj) != nil || obj == nil {
			return nil, problem(400, "Invalid object")
		}
		session, err := hostIDField(obj, "sessionId")
		if err != nil {
			return nil, err
		}
		raw, _ := json.Marshal(map[string]string{"sessionId": session})
		input = string(raw)
	default:
		return nil, problem(400, "Unsupported command")
	}
	id, err := hostIDField(f, "id")
	if err != nil {
		return nil, err
	}
	read := func() (hostCommand, error) {
		return scanCommand(tx.QueryRowContext(ctx, "SELECT "+commandColumns+" FROM host_commands WHERE id=?", id))
	}
	old, err := read()
	if err == nil {
		if old.HostID != h.ID || old.OrgID != a.Organization || old.Actor != a.Subject || old.Action != action || string(old.Input) != input {
			return nil, problem(409, "命令 ID 已被其他请求使用")
		}
		return old, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	now := time.Now().UnixMilli()
	if _, err = tx.ExecContext(ctx, "INSERT INTO host_commands(id,host_id,org_id,actor_id,action,input_json,state,created_at,expires_at,updated_at) VALUES(?,?,?,?,?,?,'pending',?,?,?)", id, h.ID, a.Organization, a.Subject, action, input, now, now+300000, now); err != nil {
		return nil, err
	}
	return read()
}

func truncateText(v string, limit int) string {
	units := utf16.Encode([]rune(v))
	if len(units) <= limit {
		return v
	}
	return string(utf16.Decode(units[:limit]))
}
func completeCommand(ctx context.Context, tx *sql.Tx, a *accessClaims, h hostTarget, id string, f fields) (any, error) {
	if h.Owner != a.Subject {
		return nil, problem(403, "Only the owner can acknowledge commands")
	}
	state, _ := f.str("state")
	if state != "succeeded" && state != "failed" {
		return nil, problem(400, "Invalid command state")
	}
	epoch, err := hostIDField(f, "epoch")
	if err != nil {
		return nil, err
	}
	if !hostIdentifier.MatchString(id) {
		return nil, problem(400, "Invalid identifier")
	}
	var detail *string
	if s, ok := f.str("error"); ok {
		s = truncateText(s, 2000)
		detail = &s
	}
	raw, err := json.Marshal(map[string]*string{"error": detail})
	if err != nil {
		return nil, err
	}
	res, err := tx.ExecContext(ctx, "UPDATE host_commands SET state=?,result_json=?,updated_at=? WHERE id=? AND host_id=? AND epoch=? AND state='running'", state, string(raw), time.Now().UnixMilli(), id, h.ID, epoch)
	if err != nil {
		return nil, err
	}
	n, err := res.RowsAffected()
	return map[string]bool{"ok": n > 0}, err
}

func (s control) hostAction(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	ctx := r.Context()
	var f fields
	if r.Method == "PUT" || r.Method == "POST" {
		var err error
		switch r.Pattern {
		case "PUT /api/v1/hosts/{id}/schedules/{schedule}":
			f, err = readLimitedObject(w, r, 32*1024)
		case "POST /api/v1/hosts/{id}/usage":
			f, err = readLimitedObject(w, r, 256*1024)
		default:
			f, err = readObject(w, r)
		}
		if err != nil {
			return err
		}
	}
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	h, err := targetHost(ctx, tx, a, r.PathValue("id"))
	if err != nil {
		return err
	}
	var result any
	status := 200
	switch r.Pattern {
	case "GET /api/v1/hosts/{id}/access":
		result, err = readHostAccess(ctx, tx, h.ID, a.Organization)
	case "GET /api/v1/hosts/{id}/commands":
		var commands []hostCommand
		commands, err = hostCommands(ctx, tx, h.ID, false)
		result = map[string]any{"commands": commands}
	case "GET /api/v1/hosts/{id}/schedules":
		var list []hostSchedule
		list, err = hostSchedules(ctx, tx, h.ID)
		result = map[string]any{"schedules": list}
	case "DELETE /api/v1/hosts/{id}":
		result, err = archiveHost(ctx, tx, a, h)
	default:
		switch r.Pattern {
		case "PUT /api/v1/hosts/{id}/schedules/{schedule}":
			result, err = changeSchedule(ctx, tx, a, h, r.PathValue("schedule"), f)
		case "POST /api/v1/hosts/{id}/usage":
			result, err = reportUsage(ctx, tx, a, h, f)
		case "PUT /api/v1/hosts/{id}/access":
			result, err = changeHostAccess(ctx, tx, a, h, f)
		case "PUT /api/v1/hosts/{id}/mailbox":
			result, err = assignMailbox(ctx, tx, a, h, f)
		case "POST /api/v1/hosts/{id}/commands":
			status = 202
			result, err = submitCommand(ctx, tx, a, h, f)
		case "POST /api/v1/hosts/{id}/commands/{command}":
			result, err = completeCommand(ctx, tx, a, h, r.PathValue("command"), f)
		}
	}
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	writeJSON(w, status, result)
	return nil
}

func (s control) registerHosts(mux *http.ServeMux) {
	for _, route := range []string{"GET /api/v1/hosts", "GET /api/v1/hosts/inventory"} {
		mux.HandleFunc(route, s.authorized("", s.hostList))
	}
	mux.HandleFunc("/api/v1/host-policy", s.authorized("", s.policy))
	for _, route := range []string{"POST /api/v1/hosts/enroll", "POST /api/v1/hosts/heartbeat"} {
		mux.HandleFunc(route, s.authorized("", s.heartbeat))
	}
	for _, route := range []string{"GET /api/v1/hosts/{id}/schedules", "PUT /api/v1/hosts/{id}/schedules/{schedule}", "POST /api/v1/hosts/{id}/usage", "GET /api/v1/hosts/{id}/access", "PUT /api/v1/hosts/{id}/access", "PUT /api/v1/hosts/{id}/mailbox", "DELETE /api/v1/hosts/{id}", "GET /api/v1/hosts/{id}/commands", "POST /api/v1/hosts/{id}/commands", "POST /api/v1/hosts/{id}/commands/{command}"} {
		mux.HandleFunc(route, s.authorized("", s.hostAction))
	}
}
