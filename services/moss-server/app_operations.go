package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type bindingTransport string

func (t bindingTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	req := r.Clone(r.Context())
	req.Header.Set("Authorization", "Bearer "+string(t))
	return http.DefaultTransport.RoundTrip(req)
}
func previewMCP(ctx context.Context, endpoint, token string, f fields) (string, error) {
	kind := stringField(f, "kind")
	target := stringField(f, "target")
	if kind != "connection" && kind != "skill" && kind != "prompt" {
		return "", problem(400, "不支持的预览类型")
	}
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	client := mcp.NewClient(&mcp.Implementation{Name: "moss-admin-preview", Version: "1.0.0"}, nil)
	session, err := client.Connect(ctx, &mcp.StreamableClientTransport{Endpoint: endpoint, HTTPClient: &http.Client{Transport: bindingTransport(token), CheckRedirect: noRedirect, Timeout: 15 * time.Second}, DisableStandaloneSSE: true, MaxRetries: -1}, nil)
	failed := problem(502, "MCP 预览失败，请检查应用的服务连接、企业 Key 和访问范围。")
	if err != nil {
		return "", failed
	}
	defer session.Close()
	switch kind {
	case "connection":
		if err = session.Ping(ctx, nil); err != nil {
			return "", failed
		}
		parts := []string{"MCP 连接正常"}
		if server := session.InitializeResult().ServerInfo; server != nil {
			if server.Name != "" {
				parts = append(parts, server.Name)
			}
			if server.Version != "" {
				parts = append(parts, server.Version)
			}
		}
		return strings.Join(parts, " · "), nil
	case "skill":
		reply, err := session.ReadResource(ctx, &mcp.ReadResourceParams{URI: target})
		if err != nil {
			return "", failed
		}
		parts := []string{}
		for _, v := range reply.Contents {
			if v.Text != "" {
				parts = append(parts, v.Text)
			}
		}
		return firstText(strings.Join(parts, "\n"), "资源没有文本内容"), nil
	default:
		reply, err := session.GetPrompt(ctx, &mcp.GetPromptParams{Name: target})
		if err != nil {
			return "", failed
		}
		parts := []string{}
		for _, v := range reply.Messages {
			if text, ok := v.Content.(*mcp.TextContent); ok {
				parts = append(parts, text.Text)
			}
		}
		return firstText(strings.Join(parts, "\n"), "模板没有文本内容"), nil
	}
}
func (s control) appPreview(w http.ResponseWriter, r *http.Request, a *accessClaims, u user) (any, error) {
	ctx := r.Context()
	if err := currentScope(ctx, s.db, a, "sessions:create"); err != nil {
		return nil, err
	}
	f, err := readLimitedObject(w, r, 8192)
	if err != nil {
		return nil, err
	}
	gateway := os.Getenv("MOSS_SERVER_APP_GATEWAY_URL")
	if gateway == "" {
		return nil, problem(503, "企业网关未配置")
	}
	if _, ok := f["generation"]; !ok {
		return nil, problem(409, "应用版本已变化，请重新选择")
	}
	args := fields{"generation": f["generation"]}
	args["sessionId"], _ = json.Marshal("admin-preview-" + uuid.NewString())
	args["instanceId"], _ = json.Marshal(r.PathValue("id"))
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	binding, err := bindApp(ctx, tx, u, a.Expires*1000, args)
	if err != nil {
		return nil, err
	}
	values := binding.(map[string]any)
	token := values["token"].(string)
	hash, err := appBindingHash(ctx, tx, token)
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	defer s.db.ExecContext(context.WithoutCancel(ctx), "DELETE FROM server_app_bindings WHERE token_hash=?", hash)
	base, err := url.Parse(gateway)
	if err != nil {
		return nil, err
	}
	endpoint, err := base.Parse(values["path"].(string))
	if err != nil {
		return nil, err
	}
	text, err := previewMCP(ctx, endpoint.String(), token, f)
	return settingObject{"text": text}, err
}
func (s control) appRuntime(ctx context.Context, a *accessClaims, id, op string) (settingObject, error) {
	app, err := getInstalled(ctx, s.db, a.Organization, id)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, problem(404, "应用不存在")
	}
	if err != nil {
		return nil, err
	}
	parsed, err := parseRelease([]byte(app.release), false)
	if err != nil {
		return nil, err
	}
	if parsed.Artifact == nil {
		return nil, problem(409, "此应用使用外部服务")
	}
	if op == "repair" {
		err = syncApp(ctx, id, nil)
		outcome := "ok"
		if err != nil {
			outcome = "error"
		}
		_, e := s.db.ExecContext(ctx, "INSERT INTO server_app_audit VALUES (?,?,?,?,?,?,?,?)", uuid.NewString(), a.Organization, a.Subject, id, "", "repair", outcome, time.Now().UnixMilli())
		if e != nil {
			return nil, e
		}
		return settingObject{"ok": true}, err
	}
	res, err := appHostRequest(ctx, "GET", "/runtime/"+id, "", nil, 5*time.Second)
	failed := problem(503, "暂时无法读取容器状态")
	if err != nil {
		return nil, failed
	}
	defer res.Body.Close()
	var payload struct{ State string }
	if res.StatusCode/100 != 2 || json.NewDecoder(res.Body).Decode(&payload) != nil {
		return nil, failed
	}
	switch payload.State {
	case "healthy", "unhealthy", "starting", "missing", "stopped":
	default:
		payload.State = "unknown"
	}
	return settingObject{"state": payload.State}, nil
}

var digitsOnly = regexp.MustCompile("^[0-9]+$")
var csvFormula = regexp.MustCompile("^(?:[[:space:]]*[=+@-]|[\t\r\n])")

func auditLine(values ...any) string {
	cols := make([]string, len(values))
	for i, v := range values {
		text, _ := v.(string)
		if csvFormula.MatchString(text) {
			text = "'" + text
		}
		cols[i] = "\"" + strings.ReplaceAll(text, "\"", "\"\"") + "\""
	}
	return strings.Join(cols, ",") + "\r\n"
}
func (s control) appAudit(w http.ResponseWriter, r *http.Request, org string) error {
	ctx := r.Context()
	q := r.URL.Query()
	now := time.Now().UnixMilli()
	params := map[string]int64{"from": 0, "until": now + 1, "limit": 100, "offset": 0}
	for name := range params {
		if !q.Has(name) {
			continue
		}
		raw := q.Get(name)
		n, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || !digitsOnly.MatchString(raw) || n > 1<<53-1 || name == "limit" && n > 250 {
			return problem(400, "审计查询参数无效")
		}
		params[name] = n
	}
	if params["until"] <= params["from"] {
		return problem(400, "结束日期应在开始日期之后")
	}
	if params["limit"] == 0 {
		return problem(400, "页大小无效")
	}
	appName := "json_extract(a.release_json,'$.displayName') || CASE WHEN a.instance_name<>'' THEN ' · ' || a.instance_name ELSE '' END"
	if s.c.Database.Driver == "mysql" {
		appName = "CONCAT_WS(' · ',JSON_UNQUOTE(JSON_EXTRACT(a.release_json,'$.displayName')),NULLIF(a.instance_name,''))"
	}
	query := ` FROM (SELECT e.id,e.org_id,e.instance_id,e.user_id,e.created_at,e.operation,e.session_ref,
	CASE WHEN e.outcome='started' AND e.created_at<? THEN 'unknown' ELSE e.outcome END AS outcome,
	u.name AS user_name,` + appName + ` AS app_name FROM server_app_audit e LEFT JOIN users u ON u.id=e.user_id AND u.org_id=e.org_id AND u.deleted_at IS NULL
	LEFT JOIN server_apps a ON a.id=e.instance_id AND a.org_id=e.org_id WHERE e.org_id=? AND e.created_at>=? AND e.created_at<?) records WHERE 1=1`
	args := []any{now - 120000, org, params["from"], min(params["until"], now+1)}
	for key, cols := range map[string][]string{"app": {"app_name", "instance_id"}, "actor": {"user_name", "user_id"}, "search": {"operation", "session_ref", "id"}} {
		if term := strings.TrimSpace(q.Get(key)); term != "" {
			filters := []string{}
			for _, col := range cols {
				filters = append(filters, "INSTR(LOWER("+col+"),LOWER(?))>0")
				args = append(args, term)
			}
			query += " AND (" + strings.Join(filters, " OR ") + ")"
		}
	}
	if op := q.Get("operation"); op != "" {
		query += " AND (operation=? OR INSTR(operation,?)=1)"
		args = append(args, op, op+"/")
	}
	if outcome := q.Get("outcome"); outcome != "" {
		query += " AND outcome=?"
		args = append(args, outcome)
	}
	order := " ORDER BY created_at DESC,id DESC"
	if q.Get("format") != "csv" {
		var total int
		if err := s.db.QueryRowContext(ctx, "SELECT COUNT(*)"+query, args...).Scan(&total); err != nil {
			return err
		}
		events, err := appRecords(ctx, s.db, "SELECT *"+query+order+" LIMIT ? OFFSET ?", append(args, params["limit"], params["offset"])...)
		if err != nil {
			return err
		}
		appJSON(w, 200, settingObject{"events": events, "total": total})
		return nil
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="server-app-audit.csv"`)
	var cursor []any
	for {
		after := ""
		if len(cursor) > 0 {
			after = " AND (created_at<? OR (created_at=? AND id<?))"
		}
		events, err := appRecords(ctx, s.db, "SELECT *"+query+after+order+" LIMIT 500", append(args, cursor...)...)
		if err != nil {
			return err
		}
		var batch strings.Builder
		if cursor == nil {
			batch.WriteRune('\ufeff')
			batch.WriteString(auditLine("时间（UTC）", "应用", "实例编号", "操作人", "用户编号", "操作", "结果", "会话", "记录编号"))
		}
		for _, row := range events {
			ts := row["created_at"].(int64)
			batch.WriteString(auditLine(time.UnixMilli(ts).UTC().Format("2006-01-02T15:04:05.000Z"), row["app_name"], row["instance_id"], row["user_name"], row["user_id"], row["operation"], row["outcome"], row["session_ref"], row["id"]))
		}
		if _, err = w.Write([]byte(batch.String())); err != nil {
			return nil
		}
		if len(events) < 500 {
			return nil
		}
		last := events[len(events)-1]
		cursor = []any{last["created_at"], last["created_at"], last["id"]}
	}
}
func (s control) appOperation(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(r.URL.Path, "/")
	op := parts[len(parts)-1]
	a, u, err := s.appActor(r, true, op)
	if err != nil {
		sendError(w, err)
		return
	}
	var result any
	switch op {
	case "audit":
		if err = s.appAudit(w, r, a.Organization); err != nil {
			sendError(w, err)
		}
		return
	case "preview":
		result, err = s.appPreview(w, r, a, u)
	default:
		result, err = s.appRuntime(r.Context(), a, r.PathValue("id"), op)
	}
	if err != nil {
		sendError(w, err)
		return
	}
	appJSON(w, 200, result)
}
