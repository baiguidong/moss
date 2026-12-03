package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
)

var appIDPattern = regexp.MustCompile("^[a-z0-9][a-z0-9._-]{0,159}$")
var leaseIDPattern = regexp.MustCompile("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$")

type appLeaseRequest struct {
	SkipActive   bool            `json:"skipActive"`
	ClearStopped bool            `json:"clearStopped"`
	ID           string          `json:"id"`
	AppID        string          `json:"appId"`
	Instance     string          `json:"instanceId"`
	AppOwner     json.RawMessage `json:"appOwner"`
	OwnerPID     uint32          `json:"ownerPid"`
	ChildPID     uint32          `json:"childPid"`
}

type leaseIdentity struct {
	PID     uint32 `json:"pid"`
	Started string `json:"started"`
}

type appLeaseRecord struct {
	Schema   int             `json:"schemaVersion"`
	ID       string          `json:"id"`
	AppID    string          `json:"appId"`
	Instance string          `json:"instanceId"`
	AppOwner json.RawMessage `json:"appOwner"`
	Marker   string          `json:"marker"`
	Owner    leaseIdentity   `json:"owner"`
}

var leaseConflict = errors.New("lease_conflict")

func leasePath(home, appID string) string {
	hash := sha256.Sum256([]byte(appID))
	return filepath.Join(home, "apps-runtime", "processes", hex.EncodeToString(hash[:]))
}

func (s *service) appLease(w http.ResponseWriter, r *http.Request) {
	var q appLeaseRequest
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32768))
	if dec.Decode(&q) != nil || dec.Decode(new(any)) != io.EOF || !leaseIDPattern.MatchString(q.ID) || !appIDPattern.MatchString(q.AppID) || q.OwnerPID == 0 {
		respond(w, 400, map[string]string{"code": "invalid_lease"})
		return
	}
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	s.leaseMu.Lock()
	defer s.leaseMu.Unlock()
	base := filepath.Join(s.home, "apps-runtime", "processes")
	dir := leasePath(s.home, q.AppID)
	file := filepath.Join(dir, q.ID+".json")
	if r.PathValue("operation") == "recover" {
		s.recoverAppLease(w, r, q, dir)
		return
	}
	owner := inspectProcess(processQuery{PID: q.OwnerPID})
	if owner.State != "alive" {
		respond(w, 409, map[string]string{"code": "owner_identity_unavailable"})
		return
	}
	marker := "--moss-app-process=" + q.ID
	record := appLeaseRecord{1, q.ID, q.AppID, q.Instance, q.AppOwner, marker, leaseIdentity{q.OwnerPID, owner.Started}}
	data, err := os.ReadFile(file)
	if err == nil {
		var saved appLeaseRecord
		if json.Unmarshal(data, &saved) != nil || saved.ID != q.ID || saved.AppID != q.AppID || saved.Marker != marker || saved.Owner != record.Owner {
			respond(w, 409, map[string]string{"code": "lease_changed"})
			return
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		respond(w, 500, map[string]string{"code": "lease_read_failed"})
		return
	}
	exists := err == nil
	var result any = map[string]string{"marker": marker}
	switch r.PathValue("operation") {
	case "acquire":
		if !exists {
			err = publishLease(base, dir, q.ID, record)
		} else {
			err = nil
		}
	case "child":
		if !exists {
			err = leaseConflict
			break
		}
		row := inspectProcess(processQuery{PID: q.ChildPID, Marker: marker})
		if q.ChildPID == 0 || row.State != "alive" || !row.MarkerMatches {
			respond(w, 409, map[string]string{"code": "child_identity_unavailable"})
			return
		}
		identity := leaseIdentity{q.ChildPID, row.Started}
		result = identity
		dst := filepath.Join(dir, q.ID+".child.json")
		_, managed := s.runningApps.Load(q.ID)
		content, _ := json.Marshal(appChildRecord{identity, managed})
		previous, readErr := os.ReadFile(dst)
		if readErr == nil {
			if !bytes.Equal(content, previous) {
				err = leaseConflict
			}
		} else if errors.Is(readErr, os.ErrNotExist) {
			tmp := filepath.Join(dir, q.ID+".child.tmp")
			if err = os.WriteFile(tmp, content, 0600); err == nil {
				err = os.Rename(tmp, dst)
			}
		} else {
			err = readErr
		}
	case "release":
		err = nil
		if exists {
			err = removeAppLease(dir, q.ID)
		}
	default:
		http.NotFound(w, r)
		return
	}
	if errors.Is(err, leaseConflict) {
		respond(w, 409, map[string]string{"code": "lease_conflict"})
		return
	}
	if err != nil {
		respond(w, 500, map[string]string{"code": "lease_write_failed", "message": err.Error()})
		return
	}
	respond(w, 200, result)
}

// Publish a nonempty directory in one rename, just like the legacy JS writer.
// A pending owner never appears at the shared path without its identity file.
func publishLease(base, dir, id string, record appLeaseRecord) error {
	if err := os.MkdirAll(base, 0700); err != nil {
		return err
	}
	staging, err := os.MkdirTemp(base, ".pending-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(staging)
	data, err := json.Marshal(record)
	if err != nil {
		return err
	}
	if err = os.WriteFile(filepath.Join(staging, id+".json"), data, 0600); err != nil {
		return err
	}
	if err = os.Rename(staging, dir); err != nil {
		if _, e := os.Lstat(dir); e == nil {
			return fmt.Errorf("%w: %s", leaseConflict, record.AppID)
		}
	}
	return err
}
