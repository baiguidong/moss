package main

import (
	"encoding/json"
	"io"
	"net/http"
	"time"
)

// The desktop keeps these timestamps for its lifetime. A replacement hostd can
// reconstruct the next timer without replaying a delivered check.
type updateSchedule struct {
	StartedAt   int64 `json:"startedAt"`
	LastCheckAt int64 `json:"lastCheckAt"`
	ResumedAt   int64 `json:"resumedAt"`
}

func (q updateSchedule) nextDue() int64 {
	const interval = int64(6 * time.Hour / time.Millisecond)
	eligible := q.LastCheckAt + time.Minute.Milliseconds()
	due := q.StartedAt + interval
	if due < eligible {
		due += ((eligible - due + interval - 1) / interval) * interval
	}
	if startup := q.StartedAt + 5000; startup >= eligible {
		due = min(due, startup)
	}
	if q.ResumedAt >= eligible {
		due = min(due, q.ResumedAt)
	}
	return due
}

func (s *service) waitForUpdateCheck(w http.ResponseWriter, r *http.Request) {
	var q updateSchedule
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
	const maxTimestamp = 1<<53 - 1 // JS safe integers
	if decoder.Decode(&q) != nil || decoder.Decode(new(any)) != io.EOF ||
		q.StartedAt <= 0 || q.StartedAt > maxTimestamp || q.LastCheckAt < 0 || q.LastCheckAt > maxTimestamp ||
		q.ResumedAt < 0 || q.ResumedAt > maxTimestamp {
		respond(w, 400, map[string]string{"code": "invalid_update_schedule"})
		return
	}

	s.mu.Lock()
	if s.stopping {
		s.mu.Unlock()
		respond(w, 503, map[string]string{"code": "service_stopping"})
		return
	}
	s.active++
	s.scheduleWaits++
	s.mu.Unlock()
	defer func() { s.mu.Lock(); s.active--; s.scheduleWaits--; s.lastUse = time.Now(); s.mu.Unlock() }()

	// One outstanding local request is the desktop's subscription. Closing the
	// socket on resume or desktop exit immediately releases the Go timer.
	controller := http.NewResponseController(w)
	controller.SetWriteDeadline(time.Time{})
	due := q.nextDue()
	timer := time.NewTimer(time.Until(time.UnixMilli(due)))
	defer timer.Stop()
	select {
	case <-timer.C:
		controller.SetWriteDeadline(time.Now().Add(5 * time.Second))
		respond(w, 200, map[string]int64{"dueAt": due})
	case <-r.Context().Done():
	case <-s.closed:
		respond(w, 503, map[string]string{"code": "service_stopping"})
	}
}
