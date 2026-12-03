package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
)

type updateHandoff struct {
	Candidate string `json:"candidateId"`
	From      string `json:"from"`
	To        string `json:"to"`
	Previous  string `json:"previousInstance"`
	Instance  string `json:"instanceId,omitempty"`
	Phase     string `json:"phase"`
}
type handoffRequest struct {
	Instance   string `json:"instanceId"`
	Executable string `json:"executable"`
	From       string `json:"from"`
	To         string `json:"to"`
	Candidate  string `json:"candidateId"`
}

func (s *service) saveHandoff(h updateHandoff) error {
	data, err := json.Marshal(h)
	if err != nil {
		return err
	}
	tmp := s.handoffPath + ".tmp"
	if err = os.WriteFile(tmp, data, 0600); err != nil {
		return err
	}
	return os.Rename(tmp, s.handoffPath)
}

func (s *service) updateHandoff(w http.ResponseWriter, r *http.Request) {
	var q handoffRequest
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192))
	if d.Decode(&q) != nil || d.Decode(new(any)) != io.EOF || q.Instance != s.instance {
		respond(w, 409, map[string]string{"code": "instance_changed"})
		return
	}
	info, err := os.Stat(q.Executable)
	if err != nil || s.binary == nil || !os.SameFile(s.binary, info) {
		respond(w, 409, map[string]string{"code": "update_binary_mismatch"})
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.stopping {
		respond(w, 503, map[string]string{"code": "service_stopping"})
		return
	}
	switch r.URL.Path {
	case "/v1/updates/identity":
		if q.To != version {
			respond(w, 409, map[string]string{"code": "update_version_mismatch"})
			return
		}
		respond(w, 200, map[string]string{"instanceId": s.instance, "phase": "running"})
	case "/v1/updates/handoff":
		if q.From != version || fullVersion(q.To) == "" || !digestPattern.MatchString(q.Candidate) {
			respond(w, 400, map[string]string{"code": "invalid_handoff"})
			return
		}
		if s.active > s.scheduleWaits {
			respond(w, 409, map[string]string{"code": "hostd_busy", "message": "后台任务正在运行，请稍后重试更新。"})
			return
		}
		h := updateHandoff{Candidate: q.Candidate, From: q.From, To: q.To, Previous: s.instance, Phase: "switching"}
		if err = s.saveHandoff(h); err != nil {
			respond(w, 500, map[string]string{"code": "handoff_write_failed"})
			return
		}
		s.stopping = true
		close(s.retire)
		respond(w, 200, h)
	default:
		if q.To != version {
			respond(w, 409, map[string]string{"code": "update_version_mismatch"})
			return
		}
		var h updateHandoff
		data, err := os.ReadFile(s.handoffPath)
		if errors.Is(err, os.ErrNotExist) {
			respond(w, 200, map[string]string{"instanceId": s.instance, "phase": "ready"})
			return
		}
		if err != nil || json.Unmarshal(data, &h) != nil {
			respond(w, 500, map[string]string{"code": "handoff_read_failed"})
			return
		}
		if h.Phase == "switching" {
			switch {
			case h.Previous == s.instance:
				respond(w, 409, map[string]string{"code": "old_instance_running"})
				return
			case h.To == version:
				h.Phase = "ready"
			case h.From == version:
				h.Phase = "rolledBack"
			default:
				respond(w, 409, map[string]string{"code": "update_version_mismatch"})
				return
			}
			h.Instance = s.instance
			if err = s.saveHandoff(h); err != nil {
				respond(w, 500, map[string]string{"code": "handoff_write_failed"})
				return
			}
		}
		respond(w, 200, map[string]string{"phase": h.Phase, "instanceId": s.instance})
	}
}
