package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"time"
	_ "time/tzdata"
)

type tokenCounts struct {
	Input      int64 `json:"inputTokens"`
	Output     int64 `json:"outputTokens"`
	CacheRead  int64 `json:"cacheReadTokens"`
	CacheWrite int64 `json:"cacheWriteTokens"`
	Total      int64 `json:"totalTokens"`
	Requests   int64 `json:"requestCount"`
}

func usageZone(ctx context.Context, q queryer) (*time.Location, error) {
	var name string
	if err := q.QueryRowContext(ctx, "SELECT timezone FROM usage_metadata WHERE id=1").Scan(&name); err != nil {
		return nil, err
	}
	return time.LoadLocation(name)
}

func reportUsage(ctx context.Context, tx *sql.Tx, a *accessClaims, h hostTarget, f fields) (any, error) {
	if a.Subject != h.Owner {
		return nil, problem(403, "Only the owner can report usage")
	}
	var events []json.RawMessage
	if json.Unmarshal(f["events"], &events) != nil || events == nil || len(events) > 200 {
		return nil, problem(400, "Invalid events")
	}
	zone, err := usageZone(ctx, tx)
	if err != nil {
		return nil, err
	}
	for _, raw := range events {
		e, err := objectField(raw)
		if err != nil {
			return nil, err
		}
		when, ok := numericField(e["occurredAt"])
		if !ok || math.Trunc(when) != when || when <= 0 || when > float64(time.Now().UnixMilli()+300000) {
			return nil, problem(400, "Invalid timestamp")
		}
		vals := [4]int64{}
		for i, key := range []string{"inputTokens", "outputTokens", "cacheReadTokens", "cacheWriteTokens"} {
			v := e[key]
			var n float64
			if len(v) == 0 || string(v) == "null" || json.Unmarshal(v, &n) != nil || math.Trunc(n) != n || n < 0 || n > 1e9 {
				return nil, problem(400, "Invalid token count")
			}
			vals[i] = int64(n)
		}
		id, err := hostString(e, "eventId", 256)
		if err != nil {
			return nil, err
		}
		if _, err := hostString(e, "model", 128); err != nil {
			return nil, err
		}
		session, err := hostString(e, "sessionId", 128)
		if err != nil {
			return nil, err
		}
		if vals == [4]int64{} {
			continue
		}
		eventKey := tokenHash(a.Subject + ":" + h.ID + ":" + id)
		at := int64(when)
		day := time.UnixMilli(at).In(zone).Format("2006-01-02")
		var owner string
		var previous int64
		err = tx.QueryRowContext(ctx, "SELECT user_id,occurred_at FROM usage_events WHERE org_id=? AND event_key=?", a.Organization, eventKey).Scan(&owner, &previous)
		if errors.Is(err, sql.ErrNoRows) {
			_, err = tx.ExecContext(ctx, `INSERT INTO usage_events(org_id,event_key,user_id,session_id,occurred_at,day,input_tokens,output_tokens,cache_read_tokens,cache_write_tokens) VALUES(?,?,?,?,?,?,?,?,?,?)`, a.Organization, eventKey, a.Subject, h.ID+":"+session, at, day, vals[0], vals[1], vals[2], vals[3])
		} else if err == nil && owner == a.Subject {
			_, err = tx.ExecContext(ctx, `UPDATE usage_events SET input_tokens=CASE WHEN input_tokens<? THEN ? ELSE input_tokens END,
 output_tokens=CASE WHEN output_tokens<? THEN ? ELSE output_tokens END,
 cache_read_tokens=CASE WHEN cache_read_tokens<? THEN ? ELSE cache_read_tokens END,
 cache_write_tokens=CASE WHEN cache_write_tokens<? THEN ? ELSE cache_write_tokens END,
 day=CASE WHEN occurred_at<? THEN ? ELSE day END,occurred_at=? WHERE org_id=? AND event_key=?`,
				vals[0], vals[0], vals[1], vals[1], vals[2], vals[2], vals[3], vals[3], at, day, max(previous, at), a.Organization, eventKey)
		}
		if err != nil {
			return nil, err
		}
	}
	return map[string]int{"accepted": len(events)}, nil
}

func (s control) usage(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	ctx := r.Context()
	id := r.PathValue("id")
	if id == "" {
		id = a.Subject
	}
	cloud := r.URL.Query().Has("host_kind")
	if cloud && r.URL.Query().Get("host_kind") != "cloud" {
		return problem(400, "Invalid host_kind")
	}
	actor, _, err := identity(ctx, s.db, a.Subject, a.Organization)
	if err != nil {
		return err
	}
	if id == actor.ID {
		if err := anyCurrentScope(a, actor, []string{"sessions:list", "sessions:list:any", "admin:users"}); err != nil {
			return err
		}
	} else {
		if err := currentScope(ctx, s.db, a, "admin:users"); err != nil {
			return err
		}
	}
	u, _, err := identity(ctx, s.db, id, a.Organization)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(404, "Unknown user_id")
	}
	if err != nil {
		return err
	}
	if id != a.Subject {
		tree, err := departments(ctx, s.db, a.Organization)
		if err != nil {
			return err
		}
		live := *a
		live.Role = actor.Role
		live.SystemRoles = nil
		if hasAdminRole(actor) {
			live.SystemRoles = []string{"admin"}
		}
		if !visibleUser(visibleDepartments(tree, actor, &live), u.DepartmentID) {
			return problem(404, "Unknown user_id")
		}
	}
	zone, err := usageZone(ctx, s.db)
	if err != nil {
		return err
	}
	query := "SELECT day,SUM(input_tokens),SUM(output_tokens),SUM(cache_read_tokens),SUM(cache_write_tokens),COUNT(*) FROM usage_events e WHERE org_id=? AND user_id=?"
	if cloud {
		query += ` AND EXISTS (SELECT 1 FROM hosts h WHERE h.org_id=e.org_id AND h.user_id=e.user_id AND h.kind='cloud'
 AND substr(e.session_id,1,length(h.id)+1)=` + s.hostPrefixSQL() + `
 AND NOT EXISTS(SELECT 1 FROM host_archives arch WHERE arch.host_id=h.id))`
	}
	rows, err := s.db.QueryContext(ctx, query+" GROUP BY day ORDER BY day", a.Organization, id)
	if err != nil {
		return err
	}
	defer rows.Close()
	type dailyCount struct {
		tokenCounts
		Day string `json:"day"`
	}
	daily := []dailyCount{}
	totals := struct {
		tokenCounts
		Days    int     `json:"activeDays"`
		PeakDay *string `json:"peakDay"`
		Peak    int64   `json:"peakTokens"`
	}{}
	for rows.Next() {
		var d dailyCount
		if err := rows.Scan(&d.Day, &d.Input, &d.Output, &d.CacheRead, &d.CacheWrite, &d.Requests); err != nil {
			return err
		}
		d.Total = d.Input + d.Output + d.CacheRead + d.CacheWrite
		daily = append(daily, d)
		totals.Input += d.Input
		totals.Output += d.Output
		totals.CacheRead += d.CacheRead
		totals.CacheWrite += d.CacheWrite
		totals.Requests += d.Requests
		totals.Total += d.Total
		if d.Total > 0 {
			totals.Days++
		}
		if d.Total > totals.Peak {
			totals.Peak = d.Total
			totals.PeakDay = &d.Day
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	now := time.Now()
	result := map[string]any{"generatedAt": now.UnixMilli(), "user": u, "timezone": zone.String(), "today": now.In(zone).Format("2006-01-02"), "totals": totals, "daily": daily}
	if s.c.NewAPI.enabled() {
		cached, err := s.newAPI.store.Get("new-api-user", a.Organization+":"+id)
		if err == nil && cached["apiKey"] != "" {
			if gateway, err := s.newAPI.request(ctx, "GET", "/api/usage/token/", cached["apiKey"], nil); err == nil && gateway != nil {
				result["gateway"] = gateway
			}
		}
	}
	noStore(w)
	writeJSON(w, 200, result)
	return nil
}
func (s control) hostPrefixSQL() string {
	if s.c.Database.Driver == "mysql" {
		return "CONCAT(h.id,':')"
	}
	return "(h.id || ':')"
}
