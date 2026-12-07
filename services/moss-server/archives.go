package main

import (
	"bytes"
	"context"
	"encoding/json"
	"maps"
	"math"
	"net/http"
	"os"
	"slices"
	"strings"
	"sync"
	"unicode/utf16"
)

type preferenceRule struct {
	Type                 string
	Enum                 []string
	Minimum, Maximum     float64
	MinLength, MaxLength int
	AdditionalProperties *preferenceRule
}
type preferenceSchema struct {
	Defaults   settingObject
	Properties map[string]preferenceRule
}

var archivePreferences = sync.OnceValue(func() map[string]preferenceSchema {
	raw, err := schemas.ReadFile("schema/archive-settings.json")
	if err != nil {
		panic(err)
	}
	var result map[string]preferenceSchema
	if err = json.Unmarshal(raw, &result); err != nil {
		panic(err)
	}
	return result
})

func (rule preferenceRule) normalize(v any) (any, bool) {
	switch rule.Type {
	case "boolean":
		_, ok := v.(bool)
		return v, ok
	case "string":
		s, ok := v.(string)
		if !ok {
			return nil, false
		}
		if len(rule.Enum) > 0 {
			return s, slices.Contains(rule.Enum, s)
		}
		s = strings.TrimSpace(s)
		n := len(utf16.Encode([]rune(s)))
		return s, n >= rule.MinLength && (rule.MaxLength == 0 || n <= rule.MaxLength)
	case "number", "integer":
		n, ok := v.(float64)
		return n, ok && n >= rule.Minimum && n <= rule.Maximum && (rule.Type == "number" || math.Trunc(n) == n)
	case "object":
		values, ok := v.(settingObject)
		if !ok || rule.AdditionalProperties == nil {
			return nil, false
		}
		for _, val := range values {
			if _, ok := rule.AdditionalProperties.normalize(val); !ok {
				return nil, false
			}
		}
		return values, true
	}
	return nil, false
}
func archiveSettings(field, raw string) settingObject {
	var values settingObject
	if json.Unmarshal([]byte(raw), &values) != nil {
		return nil
	}
	schema := archivePreferences()[field]
	result := maps.Clone(schema.Defaults)
	changed := false
	for k, v := range values {
		if rule, known := schema.Properties[k]; known {
			n, ok := rule.normalize(v)
			if !ok {
				return nil
			}
			result[k] = n
			changed = true
		}
	}
	if !changed {
		return nil
	}
	if field == "sessionMemory" {
		result["compactMaxTokens"] = max(result["compactMaxTokens"].(float64), result["compactMinTokens"].(float64))
	}
	return result
}

type archivedSession struct {
	ID, TranscriptID, Org, Owner, Cwd, TranscriptPath, ProfileDir, TranscriptDir string
	Workspace                                                                    *string
	record                                                                       settingObject
}

const archivedSessionsSQL = `SELECT s.session_id,s.transcript_session_id,s.org_id,s.user_id,s.cwd,s.transcript_path,s.profile_dir,s.transcript_dir,s.workspace_dir,s.docker_image,s.container_name,s.role,s.scopes_json,s.status,s.desired_state,s.title,s.summary,s.assistant_name,s.advanced_settings_json,s.auto_memory_json,s.session_memory_json,s.created_at,s.last_active_at,s.ended_at,c.task_id,c.source_session_id
 FROM sessions s LEFT JOIN cron_session_links c ON c.session_id=s.session_id WHERE s.deleted_at IS NULL`

func (s control) archivedSessions(ctx context.Context, where string, params ...any) ([]archivedSession, error) {
	rows, err := s.db.QueryContext(ctx, archivedSessionsSQL+" AND "+where+" ORDER BY s.last_active_at DESC", params...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	sessions := []archivedSession{}
	for rows.Next() {
		var rec archivedSession
		var role, scopeJSON, status, desired string
		var image, container, title, summary, assistant, adv, auto, memory, cron, source *string
		var created, active int64
		var ended *int64
		err = rows.Scan(&rec.ID, &rec.TranscriptID, &rec.Org, &rec.Owner, &rec.Cwd, &rec.TranscriptPath, &rec.ProfileDir, &rec.TranscriptDir, &rec.Workspace, &image, &container, &role, &scopeJSON, &status, &desired, &title, &summary, &assistant, &adv, &auto, &memory, &created, &active, &ended, &cron, &source)
		if err != nil {
			return nil, err
		}
		scopes := []string{}
		var items []any
		_ = json.Unmarshal([]byte(scopeJSON), &items)
		for _, item := range items {
			if v, ok := item.(string); ok {
				scopes = append(scopes, v)
			}
		}
		runtime := settingObject{"backend": "docker", "profileDir": rec.ProfileDir, "transcriptDir": rec.TranscriptDir}
		for k, v := range map[string]*string{"workspaceDir": rec.Workspace, "dockerImage": image, "containerName": container} {
			if v != nil {
				runtime[k] = *v
			}
		}
		rec.record = settingObject{"sessionId": rec.ID, "transcriptSessionId": rec.TranscriptID, "orgId": rec.Org, "userId": rec.Owner, "workDir": rec.Cwd, "role": role, "scopes": scopes, "runtime": runtime, "status": status, "desiredState": desired, "title": title, "summary": summary, "assistantName": assistant, "createdAt": created, "lastActiveAt": active, "endedAt": ended}
		if cron != nil && *cron != "" {
			rec.record["sessionKind"] = "cron"
			rec.record["cronTaskId"] = *cron
			rec.record["sourceSessionId"] = source
		}
		for k, v := range map[string]*string{"advancedSettings": adv, "autoMemory": auto, "sessionMemory": memory} {
			if v != nil {
				if val := archiveSettings(k, *v); val != nil {
					rec.record[k] = val
				}
			}
		}
		sessions = append(sessions, rec)
	}
	return sessions, rows.Err()
}
func recContext(rec archivedSession) settingObject {
	data, err := os.ReadFile(rec.TranscriptPath)
	if err != nil {
		return nil
	}
	lines, bad := 0, 0
	messages := []settingObject{}
	meta := []settingObject{}
	for _, line := range bytes.Split(data, []byte{'\n'}) {
		line = bytes.TrimSpace(line)
		if len(line) == 0 {
			continue
		}
		lines++
		var row settingObject
		if json.Unmarshal(line, &row) != nil {
			bad++
			continue
		}
		switch row["type"] {
		case "user", "assistant", "attachment", "system":
			if row["isSidechain"] != true {
				messages = append(messages, row)
			}
		case "custom-title", "tag", "summary", "mode":
			meta = append(meta, row)
		}
	}
	result := settingObject{"messages": messages, "transcript": settingObject{"lineCount": lines, "parseErrorCount": bad}}
	leaf, uuid := rec.TranscriptID, ""
	if len(messages) > 0 {
		last := messages[len(messages)-1]
		if v, ok := last["sessionId"].(string); ok {
			leaf = v
		}
		uuid, _ = last["uuid"].(string)
	}
	for _, row := range meta {
		kind, _ := row["type"].(string)
		field := kind
		if kind == "summary" {
			if uuid == "" || row["leafUuid"] != uuid {
				continue
			}
		} else if leaf != "" && row["sessionId"] != leaf {
			continue
		}
		if kind == "custom-title" {
			field = "customTitle"
		}
		if v, ok := row[field].(string); ok {
			result[field] = v
		}
	}
	return result
}
func (s control) getArchived(ctx context.Context, id string, a *accessClaims, scope string) (archivedSession, error) {
	rows, err := s.archivedSessions(ctx, "s.session_id=?", id)
	if err != nil {
		return archivedSession{}, err
	}
	if len(rows) == 0 {
		return archivedSession{}, problem(404, "Session not found")
	}
	rec := rows[0]
	if rec.Org != a.Organization || rec.Owner != a.Subject && !hasScope(a.Scopes, scope) {
		return rec, problem(403, "Forbidden")
	}
	return rec, nil
}
func listScope(a *accessClaims) error {
	if !hasScope(a.Scopes, "sessions:list") && !hasScope(a.Scopes, "sessions:list:any") {
		return problem(403, "Missing any scope: sessions:list, sessions:list:any")
	}
	return nil
}
func (s control) archiveRoute(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	ctx := r.Context()
	id := r.PathValue("session")
	if id != "" {
		rec, err := s.getArchived(ctx, id, a, "sessions:attach:any")
		if err != nil {
			return err
		}
		result := settingObject{"archived": true}
		if strings.HasSuffix(r.Pattern, "/tasks") {
			tasks, err := recTasks(rec)
			if err != nil {
				return err
			}
			result["tasks"] = tasks
		} else {
			result["session"] = rec.record
			result["context"] = recContext(rec)
		}
		noStore(w)
		writeJSON(w, 200, result)
		return nil
	}
	where := "s.org_id=?"
	params := []any{a.Organization}
	result := settingObject{}
	owner := r.PathValue("id")
	if owner != "" {
		u, err := s.managedUser(ctx, a, owner)
		if err != nil {
			return err
		}
		result["user"] = u
	} else {
		if err := listScope(a); err != nil {
			return err
		}
		result["archived"] = true
		if !hasScope(a.Scopes, "sessions:list:any") {
			owner = a.Subject
		}
	}
	if owner != "" {
		where += " AND s.user_id=?"
		params = append(params, owner)
	}
	list, err := s.archivedSessions(ctx, where, params...)
	if err != nil {
		return err
	}
	entries := make([]settingObject, 0, len(list))
	for _, rec := range list {
		entries = append(entries, rec.record)
	}
	result["sessions"] = entries
	writeJSON(w, 200, result)
	return nil
}
