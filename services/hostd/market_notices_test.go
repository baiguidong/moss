package main

import (
	"strings"
	"testing"
	"time"
)

func TestMarketNoticesLifecycle(t *testing.T) {
	home := t.TempDir()
	s := &service{home: home}
	owner := strings.Repeat("a", 64)
	now := time.Now().UnixMilli()
	run := func(op string, q marketQuery) marketResult {
		t.Helper()
		if !q.valid(op) {
			t.Fatalf("invalid query %s", op)
		}
		result, _, _, err := s.marketRequest(owner, op, q, now)
		if err != nil {
			t.Fatal(err)
		}
		now++
		return result
	}
	q := marketQuery{Mode: "fresh", Catalog: "moss", Generated: 1,
		Apps:      []marketApp{{ID: "notes", Version: "1.10.0", Compatible: true}, {ID: "calendar", Version: "1.0.0", Compatible: true}},
		Installed: map[string]localApp{"notes": {Version: "1.9.0"}}}
	first := run("sync", q)
	if len(first.Notices) != 1 || first.Notices[0].Kind != "update" {
		t.Fatal(first)
	}
	q.Generated++
	q.Apps[1].Version = "2.0.0"
	q.Apps = append(q.Apps, marketApp{ID: "new", Version: "1.0.0", Compatible: true}, marketApp{ID: "unsupported", Version: "1.0.0"})
	next := run("sync", q)
	if len(next.Notices) != 2 || next.Notices[1].Kind != "new" || next.Notices[0].Detected != first.Notices[0].Detected {
		t.Fatal(next)
	}
	events := []string{next.Notices[0].Event, next.Notices[1].Event}
	claim := marketQuery{Mode: "claim", Events: events}
	if len(run("claim", claim).Claimed) != 2 || len(run("claim", claim).Claimed) != 0 {
		t.Fatal("duplicate claim")
	}
	if len(run("action", marketQuery{Mode: "viewed", Events: events[:1]}).Notices) != 2 {
		t.Fatal("viewing an update dismissed it")
	}
	ignore := marketQuery{Mode: "ignore", Events: events}
	if len(run("action", ignore).Notices) != 0 {
		t.Fatal("ignore")
	}
	s = &service{home: home}
	q.Apps[2].Version = "2.0.0"
	q.Apps[0].Version = "1.10.0+build.2"
	if got := run("sync", q); len(got.Notices) != 0 {
		t.Fatal(got)
	}
	q.Apps[0].Version = "1.11.0"
	q.Generated++
	if got := run("sync", q); len(got.Notices) != 1 || got.Notices[0].Announced {
		t.Fatal(got)
	}
	if got := run("action", ignore); len(got.Notices) != 1 {
		t.Fatal("late action removed replacement")
	}
	q.Generated--
	apps := q.Apps
	q.Apps = []marketApp{}
	if got := run("sync", q); len(got.Notices) != 1 {
		t.Fatal("stale response")
	}
	q.Apps = apps
	q.Generated += 2
	q.Installed["notes"] = localApp{Version: "1.11.0"}
	q.Installed["new"] = localApp{Version: "2.0.0-rc.1"}
	if got := run("sync", q); len(got.Notices) != 1 || got.Notices[0].ID != "new" || got.Notices[0].Kind != "update" {
		t.Fatal(got)
	}
	owner = strings.Repeat("b", 64)
	if got := run("state", marketQuery{}); len(got.Notices) > 0 {
		t.Fatal("cross owner")
	}
	q.Installed = map[string]localApp{}
	q.Previous = []string{"notes", "calendar"}
	if got := run("sync", q); len(got.Notices) != 1 || got.Notices[0].Kind != "new" {
		t.Fatal("cache import", got)
	}
}

func TestMarketWaitAndBackoff(t *testing.T) {
	s := service{home: t.TempDir()}
	now := time.Now().UnixMilli()
	owner := strings.Repeat("b", 64)
	q := marketQuery{Started: now}
	_, _, due, _ := s.marketRequest(owner, "wait", q, now)
	if due != now+30000 {
		t.Fatal(due)
	}
	result, _, _, _ := s.marketRequest(owner, "wait", q, due)
	if !result.Due {
		t.Fatal("expected first check")
	}
	second, _, _, _ := s.marketRequest(owner, "wait", q, due)
	if second.Due {
		t.Fatal("two concurrent checks")
	}
	result, _, _, _ = s.marketRequest(owner, "sync", marketQuery{Mode: "failed"}, due)
	q.Revision = result.Revision
	_, _, retry, _ := s.marketRequest(owner, "wait", q, due)
	if retry != due+300000 {
		t.Fatal(retry)
	}
}
