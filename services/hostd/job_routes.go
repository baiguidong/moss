package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"
)

func ownerFor(w http.ResponseWriter, r *http.Request) string {
	owner := r.Header.Get("X-Moss-Owner")
	if !digestPattern.MatchString(owner) {
		respond(w, 400, map[string]string{"code": "invalid_owner"})
		return ""
	}
	return owner
}

func (s *service) submitJob(w http.ResponseWriter, r *http.Request) {
	owner := ownerFor(w, r)
	if owner == "" {
		return
	}
	var spec downloadSpec
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&spec); err != nil {
		respond(w, 400, map[string]string{"code": "invalid_job"})
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.stopping {
		respond(w, 503, map[string]string{"code": "service_stopping"})
		return
	}
	job, status, code := s.jobs.submit(owner, spec, func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		s.active--
		s.lastUse = time.Now()
	})
	if code != "" {
		respond(w, status, map[string]string{"code": code})
		return
	}
	if status == 202 {
		s.active++
	}
	respond(w, status, job)
}
func (s *service) jobByID(w http.ResponseWriter, r *http.Request) {
	owner := ownerFor(w, r)
	if owner == "" {
		return
	}
	d := s.jobs
	d.mu.Lock()
	defer d.mu.Unlock()
	j := d.items[r.PathValue("id")]
	if j == nil || j.Owner != owner {
		respond(w, 404, map[string]string{"code": "unknown_job"})
		return
	}
	switch r.Method {
	case "POST":
		if j.cancel != nil {
			j.cancel()
		}
	case "DELETE":
		if !terminal(j.Status.State) {
			respond(w, 409, map[string]string{"code": "job_active"})
			return
		}
		if err := d.remove(j); err != nil {
			respond(w, 500, map[string]string{"code": "storage_error"})
			return
		}
		delete(d.items, j.Status.ID)
		w.WriteHeader(204)
		return
	}
	respond(w, 200, j.Status)
}
func (d *jobStore) snapshots(owner string, seen map[string]int64) []jobStatus {
	d.mu.Lock()
	defer d.mu.Unlock()
	items := []jobStatus{}
	for _, j := range d.items {
		if j.Owner == owner && (seen == nil || j.Status.Revision > seen[j.Status.ID]) {
			items = append(items, j.Status)
			if seen != nil {
				seen[j.Status.ID] = j.Status.Revision
			}
		}
	}
	return items
}
func (s *service) listJobs(w http.ResponseWriter, r *http.Request) {
	if owner := ownerFor(w, r); owner != "" {
		respond(w, 200, s.jobs.snapshots(owner, nil))
	}
}
func (s *service) events(w http.ResponseWriter, r *http.Request) {
	owner := ownerFor(w, r)
	if owner == "" {
		return
	}
	d := s.jobs
	dirty := make(chan struct{}, 1)
	d.mu.Lock()
	d.subs[dirty] = owner
	d.mu.Unlock()
	defer func() { d.mu.Lock(); delete(d.subs, dirty); d.mu.Unlock() }()
	controller := http.NewResponseController(w)
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	seen := map[string]int64{}
	heartbeat := time.NewTicker(15 * time.Second)
	defer heartbeat.Stop()
	for {
		controller.SetWriteDeadline(time.Now().Add(5 * time.Second))
		if _, err := fmt.Fprint(w, ": heartbeat\n\n"); err != nil {
			return
		}
		for _, status := range d.snapshots(owner, seen) {
			b, _ := json.Marshal(status)
			if _, err := fmt.Fprintf(w, "data: %s\n\n", b); err != nil {
				return
			}
		}
		if err := controller.Flush(); err != nil {
			return
		}
		controller.SetWriteDeadline(time.Time{})
		select {
		case <-dirty:
		case <-heartbeat.C:
		case <-r.Context().Done():
			return
		case <-s.closed:
			return
		}
	}
}
