package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

type appChildRecord struct {
	leaseIdentity
	Managed bool `json:"hostdManaged,omitempty"`
}

func removeAppLease(dir, id string) error {
	for _, suffix := range []string{".child.tmp", ".child.json", ".json"} {
		err := os.Remove(filepath.Join(dir, id+suffix))
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	// A different Host may already have published its next lease.
	_ = os.Remove(dir)
	return nil
}

// Recover only children recorded by the Go launcher. Pre-migration leases
// need the legacy marker search, including Windows CIM timestamp rounding.
func (s *service) recoverAppLease(w http.ResponseWriter, r *http.Request, q appLeaseRequest, dir string) {
	fail := func(err error) {
		respond(w, 409, map[string]string{"code": "app_recovery_failed", "message": err.Error()})
	}
	read := func(suffix string, value any) error {
		raw, err := os.ReadFile(filepath.Join(dir, q.ID+suffix))
		if err != nil {
			return err
		}
		return json.Unmarshal(raw, value)
	}
	var child appChildRecord
	err := read(".child.json", &child)
	if errors.Is(err, os.ErrNotExist) || (err == nil && !child.Managed) {
		respond(w, 200, map[string]bool{"handled": false})
		return
	}
	if err != nil {
		fail(err)
		return
	}
	var record appLeaseRecord
	if err = read(".json", &record); err != nil {
		fail(err)
		return
	}
	if record.Schema != 1 || record.ID != q.ID || record.AppID != q.AppID || record.Marker != "--moss-app-process="+q.ID || record.Owner.PID == 0 || record.Owner.Started == "" || child.PID == 0 || child.Started == "" {
		fail(errors.New("invalid managed App lease"))
		return
	}
	owner := inspectProcess(processQuery{PID: record.Owner.PID})
	if owner.State == "unavailable" {
		fail(errors.New("cannot verify lease owner"))
		return
	}
	alive := owner.State == "alive" && owner.Started == record.Owner.Started
	if alive {
		row := inspectProcess(processQuery{PID: child.PID, Marker: record.Marker})
		stopped := row.State == "missing" && (row.TreeExists == nil || !*row.TreeExists)
		if !stopped || !(q.ClearStopped || record.Owner.PID == q.OwnerPID) {
			if q.SkipActive {
				respond(w, 200, map[string]bool{"handled": true})
				return
			}
			fail(errors.New("App Backend is already running in another Host: " + q.AppID))
			return
		}
	}
	// The live launch handler owns the Job Object/process group. Its HTTP
	// channel closes with Core and the handler completes cleanup before exit.
	if _, running := s.runningApps.Load(q.ID); running {
		fail(errors.New("App process cleanup in progress"))
		return
	}
	if err := recoverManagedTree(r.Context(), child.leaseIdentity, record.Marker); err != nil {
		fail(err)
		return
	}
	if err := removeAppLease(dir, q.ID); err != nil {
		fail(err)
		return
	}
	respond(w, 200, map[string]any{"handled": true, "pid": child.PID})
}

func recoverManagedTree(ctx context.Context, child leaseIdentity, marker string) error {
	check := func() (bool, error) {
		row := inspectProcess(processQuery{PID: child.PID, Marker: marker})
		if row.State == "missing" {
			return row.TreeExists == nil || !*row.TreeExists, nil
		}
		if row.State != "alive" || row.Started != child.Started || !row.MarkerMatches {
			return false, errors.New("App process identity changed")
		}
		return false, nil
	}
	for _, force := range []bool{false, true} {
		if gone, err := check(); gone || err != nil {
			return err
		}
		if err := signalRecoveredAppGroup(child.PID, force); err != nil {
			return err
		}
		deadline := time.Now().Add(2 * time.Second)
		for time.Now().Before(deadline) {
			if gone, err := check(); gone || err != nil {
				return err
			}
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(25 * time.Millisecond):
			}
		}
	}
	return errors.New("previous App process tree is still active")
}
