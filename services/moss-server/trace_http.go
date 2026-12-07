package main

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"golang.org/x/sys/unix"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
)

var traceUnsafe = regexp.MustCompile("[^a-zA-Z0-9._-]")

func tracePath(profile, id string) string {
	return filepath.Join(profile, "traces", traceUnsafe.ReplaceAllString(id, "_")+".jsonl")
}
func traceDigest(value any) string { raw, _ := canonicalJSON(value); return tokenHash(raw) }
func traceSetting(profile string, enabled *bool) (settingObject, error) {
	path := filepath.Join(profile, "trace-settings.json")
	settingsWrite.Lock()
	defer settingsWrite.Unlock()
	var settings settingObject
	raw, _ := os.ReadFile(path)
	_ = json.Unmarshal(raw, &settings)
	if settings == nil {
		settings = settingObject{}
	}
	fields := section(settings, "traceCapture")
	if enabled != nil {
		if fields == nil {
			fields = settingObject{}
		}
		fields["enabled"] = *enabled
		settings["traceCapture"] = fields
		if err := writeAtomicJSON(path, settings); err != nil {
			return nil, err
		}
	}
	return settingObject{"enabled": fields["enabled"] == true, "storageDir": filepath.Join(profile, "traces")}, nil
}
func traceParam(q url.Values, key string, fallback, min int64) (int64, error) {
	if !q.Has(key) {
		return fallback, nil
	}
	v, err := strconv.ParseFloat(strings.TrimSpace(q.Get(key)), 64)
	if err != nil || math.Trunc(v) != v || v < float64(min) || v > 9007199254740991 || math.IsNaN(v) {
		return 0, problem(400, "Invalid "+key)
	}
	return int64(v), nil
}
func traceMeta(rec archivedSession) settingObject {
	title := rec.ID
	if s, ok := rec.record["title"].(*string); ok && s != nil && *s != "" {
		title = *s
	}
	work := rec.Cwd
	if rec.Workspace != nil && *rec.Workspace != "" {
		work = *rec.Workspace
	}
	return settingObject{"id": rec.ID, "title": title, "projectPath": rec.Cwd, "workDir": work}
}
func traceIDs(rec archivedSession) []string {
	if rec.ID == rec.TranscriptID {
		return []string{rec.ID}
	}
	return []string{rec.ID, rec.TranscriptID}
}
func traceStat(path string) (unix.Stat_t, string, error) {
	var st unix.Stat_t
	err := unix.Stat(path, &st)
	if errors.Is(err, os.ErrNotExist) {
		return st, "missing", nil
	}
	if err != nil {
		return st, "", err
	}
	m := millis(time.Unix(st.Mtim.Sec, st.Mtim.Nsec))
	c := millis(time.Unix(st.Ctim.Sec, st.Ctim.Nsec))
	return st, fmt.Sprintf("%d:%d:%d:%s:%s", st.Dev, st.Ino, st.Size, strconv.FormatFloat(m, 'f', -1, 64), strconv.FormatFloat(c, 'f', -1, 64)), nil
}
func traceDB(profile string, readonly bool) (*sql.DB, error) {
	mode := "rw"
	if readonly {
		mode = "ro"
	}
	u := url.URL{Scheme: "file", Path: filepath.Join(profile, "db", "trace-index-v1.sqlite")}
	q := url.Values{"mode": {mode}, "_pragma": {"foreign_keys(1)", "busy_timeout(2000)"}}
	u.RawQuery = q.Encode()
	return sql.Open("sqlite", u.String())
}
func traceRevision(profile, id string) (int64, string, error) {
	path := tracePath(profile, id)
	st, sig, err := traceStat(path)
	if sig == "missing" || err != nil {
		return 0, sig, err
	}
	m := millis(time.Unix(st.Mtim.Sec, st.Mtim.Nsec))
	c := millis(time.Unix(st.Ctim.Sec, st.Ctim.Nsec))
	if mode := os.Getenv("MOSS_TRACE_LOCAL_INDEX"); mode != "off" && mode != "shadow" {
		db, err := traceDB(profile, true)
		if err == nil {
			defer db.Close()
			var rev int64
			var token, fp string
			err = db.QueryRow("SELECT s.revision,t.reset_token,s.fingerprint FROM trace_sources s JOIN trace_sessions t ON t.session_id=s.session_id WHERE s.session_id=? AND s.file_path=? AND s.state='ready' AND s.size_bytes=? AND s.mtime_ms=?", traceUnsafe.ReplaceAllString(id, "_"), path, st.Size, m).Scan(&rev, &token, &fp)
			if err == nil {
				raw, _ := base64.RawURLEncoding.DecodeString(strings.TrimPrefix(fp, "cc-haha-source-fingerprint:v2:"))
				var fields []any
				if json.Unmarshal(raw, &fields) == nil && len(fields) == 9 && fields[2] == c && fields[3] == fmt.Sprintf("%d:%d", st.Dev, st.Ino) {
					return rev, fmt.Sprintf("db:%s:%d", token, rev), nil
				}
			}
		}
	}
	// Clients compare this opaque token even when a same-size rewrite preserves mtime.
	return min(int64(9007199254740991), max(int64(1), int64(m*1000)+st.Size)), "file:" + tokenHash(sig), nil
}
func (s control) traceList(ctx context.Context, a *accessClaims, q url.Values) (any, error) {
	if err := listScope(a); err != nil {
		return nil, err
	}
	limit, err := traceParam(q, "limit", 50, 1)
	if err != nil {
		return nil, err
	}
	offset, err := traceParam(q, "offset", 0, 0)
	if err != nil {
		return nil, err
	}
	where := "s.org_id=?"
	args := []any{a.Organization}
	if !hasScope(a.Scopes, "sessions:list:any") || !hasScope(a.Scopes, "sessions:attach:any") {
		where += " AND s.user_id=?"
		args = append(args, a.Subject)
	}
	recs, err := s.archivedSessions(ctx, where, args...)
	if err != nil {
		return nil, err
	}
	type candidate struct {
		rec     archivedSession
		size    int64
		updated string
		paths   []string
	}
	matches := []candidate{}
	terms := strings.Fields(strings.ToLower(q.Get("q")))
	for _, rec := range recs {
		meta := traceMeta(rec)
		hay := strings.ToLower(strings.Join([]string{rec.ID, asText(meta["title"]), rec.Cwd, asText(meta["workDir"])}, "\n"))
		if slices.ContainsFunc(terms, func(term string) bool { return !strings.Contains(hay, term) }) {
			continue
		}
		v := candidate{rec: rec}
		for _, id := range traceIDs(rec) {
			path := tracePath(s.profileDir(rec.Owner), id)
			info, err := os.Stat(path)
			if errors.Is(err, os.ErrNotExist) {
				continue
			}
			if err != nil {
				return nil, err
			}
			if !info.Mode().IsRegular() {
				continue
			}
			v.paths = append(v.paths, path)
			v.size += info.Size()
			v.updated = max(v.updated, traceISO(info.ModTime().Round(time.Millisecond)))
		}
		if len(v.paths) > 0 {
			matches = append(matches, v)
		}
	}
	sort.SliceStable(matches, func(i, j int) bool {
		if matches[i].updated == matches[j].updated {
			return matches[i].rec.ID < matches[j].rec.ID
		}
		return matches[i].updated > matches[j].updated
	})
	total := int64(len(matches))
	out := []settingObject{}
	for _, v := range matches[min(offset, total):min(total, offset+min(200, limit))] {
		parts := []traceRecords{}
		emptyUpdated := ""
		for _, p := range v.paths {
			part, err := readTraceRecords(p)
			if err != nil {
				return nil, err
			}
			parts = append(parts, part)
			if len(part.calls) == 0 {
				if info, err := os.Stat(p); err == nil {
					emptyUpdated = max(emptyUpdated, traceISO(info.ModTime().Round(time.Millisecond)))
				}
			}
		}
		summary := summarizeTrace(parts)
		if emptyUpdated != "" && (summary.Updated == nil || *summary.Updated < emptyUpdated) {
			summary.Updated = &emptyUpdated
		}
		out = append(out, settingObject{"sessionId": v.rec.ID, "session": traceMeta(v.rec), "summary": summary, "fileSize": v.size, "fileUpdatedAt": v.updated})
	}
	settings, err := traceSetting(s.profileDir(a.Subject), nil)
	return settingObject{"traces": out, "total": total, "settings": settings, "storageDir": settings["storageDir"]}, err
}
func (s control) traceResponse(w http.ResponseWriter, r *http.Request, a *accessClaims) (any, error) {
	id := r.PathValue("session")
	call := r.PathValue("call")
	q := r.URL.Query()
	if id == "" {
		switch r.URL.Path {
		case "/api/v1/traces/settings":
			var change *bool
			if r.Method == "PUT" {
				f, err := resourceBody(w, r, 1<<20)
				if err != nil {
					return nil, err
				}
				enabled, ok := f["enabled"].(bool)
				if !ok {
					return nil, problem(400, "enabled must be boolean")
				}
				change = &enabled
			} else if r.Method != "GET" {
				return nil, problem(405, "Method not allowed")
			}
			return traceSetting(s.profileDir(a.Subject), change)
		case "/api/v1/traces":
			if r.Method != "GET" {
				return nil, problem(405, "Method not allowed")
			}
			return s.traceList(r.Context(), a, q)
		}
	}
	for _, v := range []string{id, call} {
		if v != "" && (strings.TrimSpace(v) == "" || strings.ContainsAny(v, "/\\\x00") || v == "." || v == "..") {
			return nil, problem(400, "Invalid trace id")
		}
	}
	revision := strings.HasSuffix(r.Pattern, "/revision")
	scope := "sessions:attach:any"
	if r.Method == "DELETE" && !revision && call == "" {
		scope = "sessions:terminate:any"
	} else if r.Method != "GET" {
		return nil, problem(405, "Method not allowed")
	}
	rec, err := s.getArchived(r.Context(), id, a, scope)
	if err != nil {
		return nil, err
	}
	profile := s.profileDir(rec.Owner)
	ids := traceIDs(rec)
	if r.Method == "DELETE" {
		deleted := false
		for _, key := range ids {
			err := os.Remove(tracePath(profile, key))
			if err == nil {
				deleted = true
			} else if !errors.Is(err, os.ErrNotExist) {
				return nil, err
			}
			if _, err := os.Stat(filepath.Join(profile, "db", "trace-index-v1.sqlite")); err == nil {
				db, err := traceDB(profile, false)
				if err == nil {
					_, _ = db.Exec("DELETE FROM trace_sources WHERE session_id=?", traceUnsafe.ReplaceAllString(key, "_"))
					db.Close()
				}
			}
		}
		return settingObject{"sessionId": id, "deleted": deleted}, nil
	}
	if revision {
		since, err := traceParam(q, "sinceRevision", -1, 0)
		if err != nil {
			return nil, err
		}
		hasToken := q.Has("sinceRevisionToken")
		sinceToken := q.Get("sinceRevisionToken")
		if hasToken && (sinceToken == "" || jsLength(sinceToken) > 512) {
			return nil, problem(400, "Invalid revision token")
		}
		var rev int64
		tokens := []string{}
		for _, key := range ids {
			n, t, err := traceRevision(profile, key)
			if err != nil {
				return nil, err
			}
			rev += n
			tokens = append(tokens, t)
		}
		_, sig, err := traceStat(rec.TranscriptPath)
		if err != nil {
			return nil, err
		}
		token := traceDigest([]any{tokens, sig})
		changed := since != rev
		if hasToken {
			changed = token != sinceToken
		}
		return settingObject{"sessionId": id, "revision": rev, "revisionToken": token, "changed": changed, "reset": since > rev || since == rev && hasToken && token != sinceToken}, nil
	}
	parts := []traceRecords{}
	calls := []settingObject{}
	events := []settingObject{}
	if call != "" {
		slices.Reverse(ids)
	}
	for _, key := range ids {
		records, err := readTraceRecords(tracePath(profile, key))
		if err != nil {
			return nil, err
		}
		parts = append(parts, records)
		for _, v := range records.calls {
			v["sessionId"] = id
			if call != "" {
				if v["id"] == call {
					return settingObject{"call": v}, nil
				}
				continue
			}
			trimTrace(v)
			calls = append(calls, v)
		}
		for _, v := range records.events {
			v["sessionId"] = id
			events = append(events, v)
		}
	}
	if call != "" {
		return nil, problem(404, "Trace call not found")
	}
	sortTraceRows(calls, "startedAt")
	sortTraceRows(events, "timestamp")
	msgs := readTraceMessages(rec.TranscriptPath)
	return settingObject{"sessionId": id, "session": traceMeta(rec), "summary": summarizeTrace(parts), "calls": calls, "events": events, "messages": msgs, "messageSignature": traceDigest(msgs)}, nil
}
func (s control) traceRoute(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	data, err := s.traceResponse(w, r, a)
	if err != nil {
		return err
	}
	noStore(w)
	writeJSON(w, 200, data)
	return nil
}
