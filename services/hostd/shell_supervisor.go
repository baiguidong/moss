package main

import (
	"context"
	"os"
	"time"
)

// The HTTP server has drained launch requests. A desktop disconnect alone
// never takes this path. Only stop units owned by this daemon incarnation.
func (m *shellStore) shutdown(ctx context.Context) {
	m.mu.Lock()
	for _, t := range m.tasks {
		if t.wake != nil && !t.row.Confirmed {
			m.stop(t, "shutdown")
		}
	}
	for {
		waiting := false
		for _, t := range m.tasks {
			if t.wake != nil && t.row.Status == "stopping" {
				waiting = true
				break
			}
		}
		changed := m.changed
		m.mu.Unlock()
		if !waiting {
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-changed:
			m.mu.Lock()
		}
	}
}

// reserve serializes duplicate checks with the durable starting record.
// A retry can retrieve the original receipt, including a completed task.
func (m *shellStore) reserve(instance, session string, q shellLaunch) (*shellTask, string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	key := shellKey(session, q.ID)
	for _, t := range m.tasks {
		r := t.row
		sameOwner := r.Session == session && r.Agent == q.Agent
		if sameOwner && r.Request == q.Request {
			if r.Fingerprint != q.Fingerprint {
				return nil, "request_conflict"
			}
			return t, "replay"
		}
	}
	for _, t := range m.tasks {
		r := t.row
		if r.End != 0 {
			continue
		}
		sameOwner := r.Session == session && r.Agent == q.Agent
		if q.Resource != "" && q.Resource == r.Resource ||
			sameOwner && q.Fingerprint == r.Fingerprint && (r.Background || q.Background || r.Status != "running") {
			if sameOwner {
				return t, "busy"
			}
			return nil, "resource_busy"
		}
	}
	if m.tasks[key] != nil {
		return nil, "id_conflict"
	}
	t := &shellTask{row: shellRecord{
		Session: session, Agent: q.Agent, ID: q.ID, Request: q.Request, Instance: instance,
		Start: time.Now().UnixMilli(), Description: q.Description, Background: q.Background || q.Monitor, Monitor: q.Monitor,
		Fingerprint: q.Fingerprint, Resource: q.Resource, Output: q.Output, Status: "starting",
	}, wake: make(chan struct{}, 1), changed: make(chan struct{})}
	if err := m.publish(t); err != nil {
		return nil, "storage_error"
	}
	m.tasks[key] = t
	return t, ""
}

func (m *shellStore) start(t *shellTask, q shellLaunch) *shellUnit {
	m.mu.Lock()
	defer m.mu.Unlock()
	if t.row.Status == "stopping" {
		m.finish(t, "stopped", 137, "")
		return nil
	}
	f, err := os.OpenFile(q.Output, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		t.row.Error = "Cannot create task output file"
		m.finish(t, "failed", 126, "")
		return nil
	}
	defer f.Close()
	stderr := f
	if q.Monitor {
		stderr, err = os.OpenFile(q.Output+".stderr", os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
		if err != nil {
			t.row.Error = "Cannot create monitor error file"
			m.finish(t, "failed", 126, "")
			return nil
		}
		defer stderr.Close()
	}
	unit, err := launchShell(q, f, stderr)
	if err != nil {
		t.row.Error = "Cannot start managed shell"
		m.finish(t, "failed", 126, "")
		return nil
	}
	t.row.Status = "running"
	t.row.PID, t.row.Unit = unit.pid, unit.kind
	m.publish(t)
	return unit
}

// Called only before spawn, or after the OS confirms the whole unit is empty.
func (m *shellStore) finish(t *shellTask, status string, code int, signal string) {
	t.row.Status, t.row.Exit, t.row.Signal = status, &code, signal
	t.row.End, t.row.Confirmed = time.Now().UnixMilli(), true
	if status != "failed" {
		t.row.Error = ""
	}
	m.publish(t)
}

func (m *shellStore) stop(t *shellTask, reason string) {
	if t.row.End != 0 || t.wake == nil || t.row.Status == "stopping" {
		return
	}
	t.row.Status, t.row.Error = "stopping", ""
	t.row.StopAt, t.row.StopReason = time.Now().UnixMilli(), reason
	m.publish(t)
	select {
	case t.wake <- struct{}{}:
	default:
	}
}

// One goroutine owns the handles and all OS operations. A failed verification
// keeps the unit alive for late exits and retries, never a second signal loop.
func (m *shellStore) supervise(t *shellTask, u *shellUnit, timeout, maxOutput int64) {
	defer u.close()
	type rootResult struct {
		code   int
		signal string
	}
	exited := make(chan rootResult, 1)
	go func() { code, sig := u.wait(); exited <- rootResult{code, sig} }()
	var root *rootResult
	var sent, forced bool
	var stopAt, verifySince time.Time
	timer := time.NewTimer(time.Second)
	defer timer.Stop()
	for {
		select {
		case result := <-exited:
			root = &result
		case <-t.wake:
		case <-timer.C:
		}
		m.mu.Lock()
		r := &t.row
		if r.Status == "running" && (!r.Background || r.Monitor) && timeout > 0 && time.Now().UnixMilli()-r.Start >= timeout {
			m.stop(t, "timeout")
		}
		if r.Status == "running" && r.Background {
			var size int64
			if info, err := os.Stat(r.Output); err == nil {
				size = info.Size()
			}
			if r.Monitor {
				if info, err := os.Stat(r.Output + ".stderr"); err == nil {
					size += info.Size()
				}
			}
			if size > maxOutput {
				m.stop(t, "output_limit")
			}
		}
		delay := time.Second
		if root != nil || r.Status == "stopping" {
			empty, err := u.empty()
			if err == nil {
				verifySince = time.Time{}
			}
			switch {
			case err != nil:
				// macOS can return EPERM for kill(-pgid, 0) while the last
				// member is being reaped. Recheck only, without sending a
				// second signal or releasing the original stop request.
				if sent && r.Status == "stopping" && time.Since(stopAt) < 5*time.Second {
					if verifySince.IsZero() {
						verifySince = time.Now()
					}
					if time.Since(verifySince) < 300*time.Millisecond {
						delay = 30 * time.Millisecond
						break
					}
				}
				if r.Status != "unknown" {
					r.Status, r.Error = "unknown", "Cannot verify managed processes: "+err.Error()
					m.publish(t)
				}
				stopAt = time.Time{}
			case empty && root != nil:
				status := "completed"
				if sent {
					status = "stopped"
				} else if root.code != 0 {
					status = "failed"
				}
				r.Error = ""
				m.finish(t, status, root.code, root.signal)
				m.mu.Unlock()
				return
			case r.Status == "stopping":
				delay = 30 * time.Millisecond
				if stopAt.IsZero() || !forced && time.Since(stopAt) >= 500*time.Millisecond {
					if !empty {
						if err := u.terminate(!stopAt.IsZero()); err != nil {
							r.Status, r.Error = "stop_failed", "OS denied process termination"
							stopAt = time.Time{}
							m.publish(t)
							break
						}
						sent = true
					}
					forced = !stopAt.IsZero()
					if !forced {
						stopAt = time.Now()
					}
				}
				if !stopAt.IsZero() && time.Since(stopAt) > 5*time.Second {
					r.Status, r.Error = "stop_failed", "Timed out waiting for managed processes"
					stopAt = time.Time{}
					m.publish(t)
				}
			case root != nil:
				delay = 150 * time.Millisecond
			}
		}
		m.mu.Unlock()
		timer.Reset(delay)
	}
}
