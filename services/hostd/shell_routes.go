package main

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"
)

type shellQuery struct {
	ID            string `json:"id"`
	Agent         string `json:"agentId"`
	Instance      string `json:"instanceId"`
	Version       uint64 `json:"version"`
	History       bool   `json:"history"`
	BeforeVersion uint64 `json:"beforeVersion"`
	Reason        string `json:"reason"`
}

func (s *service) shellRoute(w http.ResponseWriter, r *http.Request) {
	if s.shells == nil {
		respond(w, 503, map[string]string{"code": "shells_unavailable"})
		return
	}
	session, op := r.Header.Get("X-Moss-Owner"), strings.TrimPrefix(r.URL.Path, "/v1/shells/")
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<20))
	decoder.DisallowUnknownFields()
	var q shellQuery
	var launch shellLaunch
	var body any = &q
	if op == "start" {
		body = &launch
	}
	if !shellID.MatchString(session) || decoder.Decode(body) != nil || decoder.Decode(new(any)) != io.EOF ||
		op == "start" && !launch.valid() || q.Agent != "" && !shellID.MatchString(q.Agent) {
		respond(w, 400, map[string]string{"code": "invalid_shell_request"})
		return
	}
	m := s.shells
	if op == "start" {
		s.mu.Lock()
		if s.stopping {
			s.mu.Unlock()
			respond(w, 503, map[string]string{"code": "service_stopping"})
			return
		}
		s.active++
		s.mu.Unlock()
		release := func() { s.mu.Lock(); s.active--; s.lastUse = time.Now(); s.mu.Unlock() }
		t, code := m.reserve(s.instance, session, launch)
		if code != "" {
			release()
			if t == nil {
				respond(w, 409, map[string]string{"code": code})
				return
			}
		} else if u := m.start(t, launch); u != nil {
			go func(timeout, limit int64) {
				defer release()
				m.supervise(t, u, timeout, limit)
			}(launch.Timeout, launch.MaxOutput)
		} else {
			release()
		}
		m.mu.Lock()
		row := t.row
		m.mu.Unlock()
		respond(w, 200, map[string]any{"task": row, "disposition": code})
		return
	}
	if op == "list" {
		m.mu.Lock()
		if q.Version != 0 && q.Instance == s.instance && q.Version == m.revision {
			changed := m.changed
			m.mu.Unlock()
			select {
			case <-r.Context().Done():
				return
			case <-changed:
			case <-time.After(3 * time.Second):
			}
			m.mu.Lock()
		}
		view := m.snapshot(s.instance, session, q)
		m.mu.Unlock()
		respond(w, 200, view)
		return
	}
	m.mu.Lock()
	t := m.tasks[shellKey(session, q.ID)]
	if t == nil || q.Agent != "" && q.Agent != t.row.Agent {
		m.mu.Unlock()
		respond(w, 404, map[string]string{"code": "unknown_shell"})
		return
	}
	if q.Instance != t.row.Instance {
		m.mu.Unlock()
		respond(w, 409, map[string]string{"code": "instance_changed"})
		return
	}
	switch op {
	case "stop":
		switch q.Reason {
		case "timeout", "output_limit", "shutdown", "abort", "agent_exit":
		default:
			q.Reason = "user"
		}
		m.stop(t, q.Reason)
	case "background":
		if !t.row.Background && t.row.End == 0 && t.wake != nil {
			t.row.Background = true
			m.publish(t)
		}
	case "get":
	default:
		m.mu.Unlock()
		respond(w, 404, map[string]string{"code": "unknown_shell_operation"})
		return
	}
	timer := time.NewTimer(6 * time.Second)
	if op == "get" {
		timer.Reset(3 * time.Second)
	}
	defer timer.Stop()
	for op == "stop" && t.row.Status == "stopping" || op == "get" && q.Version == t.row.Version && t.row.End == 0 {
		changed := t.changed
		m.mu.Unlock()
		select {
		case <-r.Context().Done():
			return
		case <-timer.C:
			m.mu.Lock()
			goto send
		case <-changed:
			m.mu.Lock()
		}
	}
send:
	row := t.row
	m.mu.Unlock()
	respond(w, 200, row)
}
