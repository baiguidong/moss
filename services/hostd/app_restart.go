package main

import (
	"encoding/json"
	"io"
	"net/http"
	"time"
)

type appRestartSettings struct {
	Failures  []int64 `json:"failures"`
	Window    int64   `json:"windowMs"`
	Threshold int     `json:"threshold"`
	Base      int64   `json:"baseMs"`
	Max       int64   `json:"maxMs"`
}

type appRestartDecision struct {
	Failures  []int64 `json:"failures"`
	CrashLoop bool    `json:"crashLoop"`
	RetryAt   int64   `json:"retryAt"`
}

// Seed from the Core's last observed exit so a replacement hostd can continue
// the same crash window. Explicit restart supplies an empty failure history.
func (q *appRestartSettings) afterExit(now int64) *appRestartDecision {
	if q == nil || q.Window <= 0 || q.Threshold <= 0 || q.Base <= 0 || q.Max <= 0 || q.Max > 1<<31-1 {
		return nil
	}
	recent := make([]int64, 0, len(q.Failures)+1)
	for _, stamp := range q.Failures {
		if now-stamp < q.Window {
			recent = append(recent, stamp)
		}
	}
	recent = append(recent, now)
	d := &appRestartDecision{Failures: recent, CrashLoop: len(recent) >= q.Threshold}
	if !d.CrashLoop {
		delay := min(q.Base, q.Max)
		for i := 1; i < len(recent) && delay < q.Max; i++ {
			delay = min(q.Max, 2*delay)
		}
		d.RetryAt = now + delay
	}
	return d
}

func (s *service) waitAppRestart(w http.ResponseWriter, r *http.Request) {
	var q struct {
		RetryAt int64 `json:"retryAt"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
	if dec.Decode(&q) != nil || dec.Decode(new(any)) != io.EOF || q.RetryAt <= 0 || q.RetryAt-time.Now().UnixMilli() > 1<<31-1 {
		respond(w, 400, map[string]string{"code": "invalid_restart_deadline"})
		return
	}
	http.NewResponseController(w).SetWriteDeadline(time.Time{})
	timer := time.NewTimer(time.Until(time.UnixMilli(q.RetryAt)))
	defer timer.Stop()
	select {
	case <-r.Context().Done():
	case <-s.closed:
		respond(w, 503, map[string]string{"code": "service_stopping"})
	case <-timer.C:
		respond(w, 200, map[string]bool{"ready": true})
	}
}
