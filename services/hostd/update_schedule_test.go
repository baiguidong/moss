package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestUpdateScheduleMatchesDesktopTimers(t *testing.T) {
	const start int64 = 1_800_000_000_000
	const period int64 = 6 * 60 * 60 * 1000
	for _, tc := range []struct {
		name               string
		last, resume, want int64 // offsets from desktop launch, zero means absent
	}{
		{"startup", 0, 0, 5000},
		{"early resume", 0, 1000, 1000},
		{"startup suppressed after early resume", 1000, 0, period},
		{"resume within cooldown", 5000, 64_999, period},
		{"resume exactly one minute later", 5000, 65_000, 65_000},
		{"six-hour tick after startup", 5000, 0, period},
		{"tick exactly on cooldown boundary", period - 60_000, 0, period},
		{"tick skipped after recent resume", period - 59_999, 0, 2 * period},
		{"multiple missed ticks coalesced after reconnection", 3*period + 8000, 0, 4 * period},
		{"old resume not replayed", period, period, 2 * period},
	} {
		t.Run(tc.name, func(t *testing.T) {
			q := updateSchedule{StartedAt: start}
			if tc.last != 0 {
				q.LastCheckAt = start + tc.last
			}
			if tc.resume != 0 {
				q.ResumedAt = start + tc.resume
			}
			if got := q.nextDue() - start; got != tc.want {
				t.Fatalf("got %d ms, want %d ms", got, tc.want)
			}
		})
	}
}

func TestInvalidUpdateSchedule(t *testing.T) {
	s := &service{}
	for _, body := range []string{`{}`, `{"startedAt":-1}`, `{"startedAt":1,"resumedAt":-1}`, `{"startedAt":9007199254740992}`, `{"startedAt":1}{}`} {
		w := httptest.NewRecorder()
		s.waitForUpdateCheck(w, httptest.NewRequest("POST", "/", strings.NewReader(body)))
		if w.Code != 400 {
			t.Errorf("%s returned %d", body, w.Code)
		}
	}
}
