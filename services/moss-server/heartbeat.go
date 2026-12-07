package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
)

type hostPolicy struct {
	Revision int64           `json:"revision"`
	Settings json.RawMessage `json:"settings"`
}

func readHostPolicy(ctx context.Context, q queryer, org string) (hostPolicy, error) {
	p := hostPolicy{Settings: json.RawMessage("{}")}
	var raw string
	err := q.QueryRowContext(ctx, "SELECT revision,settings_json FROM host_policies WHERE org_id=?", org).Scan(&p.Revision, &raw)
	if errors.Is(err, sql.ErrNoRows) {
		return p, nil
	}
	if err == nil {
		p.Settings = json.RawMessage(raw)
	}
	return p, err
}
func (s control) policy(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	ctx := r.Context()
	if r.Method == "GET" {
		p, err := readHostPolicy(ctx, s.db, a.Organization)
		if err != nil {
			return err
		}
		writeJSON(w, 200, p)
		return nil
	}
	if r.Method != "PUT" {
		return problem(405, "Method not allowed")
	}
	if err := currentScope(ctx, s.db, a, "admin:settings"); err != nil {
		return err
	}
	f, err := readObject(w, r)
	if err != nil {
		return err
	}
	settings, err := objectField(f["settings"])
	if err != nil {
		return err
	}
	for key, value := range settings {
		if key != "agentTeamsEnabled" && key != "bypassPermissions" && key != "useEnterpriseModel" || string(value) != "false" && string(value) != "true" {
			return problem(400, "Unsupported policy field")
		}
	}
	if string(settings["useEnterpriseModel"]) == "true" && !s.c.NewAPI.enabled() {
		return problem(400, "请先配置 New API 网关")
	}
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	p, err := readHostPolicy(ctx, tx, a.Organization)
	if err != nil {
		return err
	}
	p.Revision++
	p.Settings = f["settings"]
	if p.Revision == 1 {
		_, err = tx.ExecContext(ctx, "INSERT INTO host_policies(org_id,revision,settings_json,actor_id,updated_at) VALUES(?,1,?,?,?)", a.Organization, string(p.Settings), a.Subject, time.Now().UnixMilli())
	} else {
		_, err = tx.ExecContext(ctx, "UPDATE host_policies SET revision=?,settings_json=?,actor_id=?,updated_at=? WHERE org_id=?", p.Revision, string(p.Settings), a.Subject, time.Now().UnixMilli(), a.Organization)
	}
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	writeJSON(w, 200, p)
	return nil
}

func objectField(raw json.RawMessage) (fields, error) {
	var f fields
	if json.Unmarshal(raw, &f) != nil || f == nil {
		return nil, problem(400, "Invalid object")
	}
	return f, nil
}

func numericField(raw json.RawMessage) (float64, bool) {
	if len(raw) == 0 {
		return 0, false
	}
	switch string(raw) {
	case "true":
		return 1, true
	case "false", "null":
		return 0, true
	}
	s := string(raw)
	if s[0] == '"' {
		if json.Unmarshal(raw, &s) != nil {
			return 0, false
		}
		s = strings.TrimSpace(s)
		if s == "" {
			return 0, true
		}
	}
	n, err := strconv.ParseFloat(s, 64)
	return n, err == nil && !math.IsNaN(n) && !math.IsInf(n, 0)
}
func hostString(f fields, key string, max int) (string, error) {
	v, _ := f.str(key)
	if v == "" || len(utf16.Encode([]rune(v))) > max {
		return "", problem(400, "Invalid field")
	}
	return v, nil
}
func hostItems(raw json.RawMessage) ([]fields, error) {
	var items []json.RawMessage
	if json.Unmarshal(raw, &items) != nil {
		return nil, nil
	}
	result := []fields{}
	for _, item := range items[:min(len(items), 100)] {
		f, err := objectField(item)
		if err != nil {
			return nil, err
		}
		result = append(result, f)
	}
	return result, nil
}

type heartbeat struct {
	ID, Kind, Name, Version, Platform, Epoch string
	Status                                   string
	Schedules                                []fields
}

func parseHeartbeat(f fields, id string) (heartbeat, error) {
	h := heartbeat{ID: id}
	var err error
	status := fields{}
	if raw := f["status"]; len(raw) > 0 && string(raw) != "null" && string(raw) != "false" && string(raw) != "0" && string(raw) != `""` {
		status, err = objectField(raw)
		if err != nil {
			return h, err
		}
	}
	count, ok := numericField(status["activeSessions"])
	if len(status["activeSessions"]) != 0 && !ok || count < 0 || count > 10000 || math.Trunc(count) != count {
		return h, problem(400, "Invalid activity count")
	}
	h.Kind, _ = f.str("kind")
	if h.Kind != "desktop" && h.Kind != "cloud" {
		return h, problem(400, "Invalid host kind")
	}
	tasks, err := hostItems(status["tasks"])
	if err != nil {
		return h, err
	}
	normalized := []any{}
	for _, item := range tasks {
		taskID, err := hostIDField(item, "id")
		if err != nil {
			return h, err
		}
		title, _ := item.str("title")
		state, _ := item.str("state")
		if state != "failed" && state != "running" {
			state = "idle"
		}
		updated, _ := numericField(item["updatedAt"])
		normalized = append(normalized, map[string]any{"id": taskID, "title": truncateText(title, 200), "state": state, "updatedAt": updated})
	}
	rev, _ := numericField(status["policyRevision"])
	raw, err := json.Marshal(map[string]any{"tasks": normalized, "activeSessions": count, "paused": string(status["paused"]) == "true", "policyRevision": rev})
	if err != nil {
		return h, err
	}
	h.Status = string(raw)
	h.Schedules, err = hostItems(f["schedules"])
	if err != nil {
		return h, err
	}
	for _, report := range h.Schedules {
		if _, err := hostIDField(report, "id"); err != nil {
			return h, err
		}
	}
	if h.Name, err = hostString(f, "name", 255); err != nil {
		return h, err
	}
	if h.Version, err = hostString(f, "version", 128); err != nil {
		return h, err
	}
	if h.Platform, err = hostString(f, "platform", 32); err != nil {
		return h, err
	}
	h.Epoch, err = hostIDField(f, "epoch")
	return h, err
}

type hostSchedule struct {
	ID       string          `json:"id"`
	Revision int64           `json:"revision"`
	Config   json.RawMessage `json:"config"`
	Deleted  bool            `json:"deleted"`
	Applied  int64           `json:"appliedRevision"`
	Error    *string         `json:"error"`
}

func hostSchedules(ctx context.Context, q queryer, id string) ([]hostSchedule, error) {
	rows, err := q.QueryContext(ctx, "SELECT id,revision,config_json,deleted,applied_revision,error FROM host_schedules WHERE host_id=? AND (deleted=0 OR applied_revision<revision) ORDER BY updated_at", id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []hostSchedule{}
	for rows.Next() {
		var item hostSchedule
		var raw string
		if err := rows.Scan(&item.ID, &item.Revision, &raw, &item.Deleted, &item.Applied, &item.Error); err != nil {
			return nil, err
		}
		item.Config = json.RawMessage(raw)
		list = append(list, item)
	}
	return list, rows.Err()
}

func processHeartbeat(ctx context.Context, tx *sql.Tx, a *accessClaims, h heartbeat, enroll bool) (map[string]any, error) {
	var org, owner, kind, epoch string
	err := tx.QueryRowContext(ctx, "SELECT org_id,user_id,kind,epoch FROM hosts WHERE id=?", h.ID).Scan(&org, &owner, &kind, &epoch)
	exists := err == nil
	if !exists && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	access, err := readHostAccess(ctx, tx, h.ID, a.Organization)
	if err != nil {
		return nil, err
	}
	if enroll && !access.Allowed {
		return nil, problem(403, "电脑已被撤销")
	}
	if exists && (org != a.Organization || owner != a.Subject || kind != h.Kind) {
		return nil, problem(403, "电脑归属不匹配")
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM host_archives WHERE host_id=?", h.ID); err != nil {
		return nil, err
	}
	now := time.Now().UnixMilli()
	result := map[string]any{"access": access, "commands": []hostCommand{}, "modelConfig": nil}
	if !access.Allowed {
		_, err := tx.ExecContext(ctx, "UPDATE hosts SET last_seen=? WHERE id=?", now, h.ID)
		return result, err
	}
	if exists && epoch != h.Epoch {
		if _, err := tx.ExecContext(ctx, "UPDATE host_commands SET state='failed',result_json=?,updated_at=? WHERE host_id=? AND state='running'", `{"error":"Host 已重启，请核查执行结果；未自动重放。"}`, now, h.ID); err != nil {
			return nil, err
		}
	}
	if exists {
		_, err = tx.ExecContext(ctx, "UPDATE hosts SET name=?,version=?,platform=?,epoch=?,status_json=?,last_seen=? WHERE id=?", h.Name, h.Version, h.Platform, h.Epoch, h.Status, now, h.ID)
	} else {
		_, err = tx.ExecContext(ctx, "INSERT INTO hosts(name,version,platform,epoch,status_json,last_seen,id,org_id,user_id,kind,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)", h.Name, h.Version, h.Platform, h.Epoch, h.Status, now, h.ID, a.Organization, a.Subject, h.Kind, now)
	}
	if err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, "UPDATE host_commands SET state='expired',updated_at=? WHERE host_id=? AND state='pending' AND expires_at<=?", now, h.ID, now); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, "UPDATE host_commands SET state='failed',result_json=?,updated_at=? WHERE host_id=? AND state='running' AND expires_at<=?", `{"error":"未收到执行回执，请核查结果。"}`, now, h.ID, now); err != nil {
		return nil, err
	}
	commands, err := hostCommands(ctx, tx, h.ID, true)
	if err != nil {
		return nil, err
	}
	for _, c := range commands {
		if _, err := tx.ExecContext(ctx, "UPDATE host_commands SET state='running',epoch=?,updated_at=? WHERE id=?", h.Epoch, now, c.ID); err != nil {
			return nil, err
		}
	}
	result["commands"] = commands
	for _, report := range h.Schedules {
		id, _ := report.str("id")
		rev, _ := numericField(report["revision"])
		applied := rev
		var detail *string
		if s, _ := report.str("error"); s != "" {
			s = truncateText(s, 500)
			detail = &s
			applied = 0
		}
		if _, err := tx.ExecContext(ctx, "UPDATE host_schedules SET applied_revision=?,error=? WHERE id=? AND host_id=? AND revision=?", applied, detail, id, h.ID, rev); err != nil {
			return nil, err
		}
	}
	if result["policy"], err = readHostPolicy(ctx, tx, a.Organization); err != nil {
		return nil, err
	}
	mailbox, err := hostMailbox(ctx, tx, a.Organization, a.Subject)
	if err != nil {
		return nil, err
	}
	result["mailbox"] = mailbox == h.ID
	if result["schedules"], err = hostSchedules(ctx, tx, h.ID); err != nil {
		return nil, err
	}
	return result, nil
}

func (s control) heartbeat(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	f, err := readObject(w, r)
	if err != nil {
		return err
	}
	id, err := hostIDField(f, "id")
	if err != nil {
		return err
	}
	enroll := strings.HasSuffix(r.URL.Path, "/enroll")
	ctx := r.Context()
	if a.Role == "host" {
		if enroll || a.KeyID != id {
			return problem(403, "Host credential is bound to another computer")
		}
	} else if err := currentScope(ctx, s.db, a, "sessions:create"); err != nil {
		return err
	}
	h, err := parseHeartbeat(f, id)
	if err != nil {
		return err
	}
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	result, err := processHeartbeat(ctx, tx, a, h, enroll)
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	if result["access"].(hostAccess).Allowed && s.c.NewAPI.enabled() {
		cfg, err := s.modelAccess(ctx, a)
		if err != nil {
			return err
		}
		result["modelConfig"] = cfg
	}
	if enroll {
		tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
		if err != nil {
			return err
		}
		defer tx.Rollback()
		token := "moss_host_" + randomURL(32)
		if _, err := tx.ExecContext(ctx, "DELETE FROM host_credentials WHERE host_id=?", h.ID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO host_credentials(token_hash,host_id,created_at) VALUES(?,?,?)", tokenHash(token), h.ID, time.Now().UnixMilli()); err != nil {
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
		result["token"] = token
	}
	writeJSON(w, 200, result)
	return nil
}
