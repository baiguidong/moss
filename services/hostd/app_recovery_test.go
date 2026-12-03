package main

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestRecoveryLeavesLiveOwnerAndOnlyRemovesManagedLease(t *testing.T) {
	s := &service{home: t.TempDir()}
	id := "00000000-0000-0000-0000-000000000004"
	dir := leasePath(s.home, "fixture")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	stopped := uint32(2000000000)
	if inspectProcess(processQuery{PID: stopped}).State != "missing" {
		t.Skip("fixture PID unavailable")
	}
	pid := uint32(os.Getpid())
	owner := inspectProcess(processQuery{PID: pid})
	record := appLeaseRecord{ID: id, AppID: "fixture", Schema: 1, Owner: leaseIdentity{pid, owner.Started}, Marker: "--moss-app-process=" + id}
	write := func(suffix string, value any) {
		raw, err := json.Marshal(value)
		if err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(filepath.Join(dir, id+suffix), raw, 0600); err != nil {
			t.Fatal(err)
		}
	}
	write(".json", record)
	write(".child.json", appChildRecord{leaseIdentity{stopped, "old"}, true})
	call := func() (bool, int) {
		q := appLeaseRequest{ID: id, AppID: "fixture", OwnerPID: stopped, SkipActive: true}
		raw, _ := json.Marshal(q)
		r := httptest.NewRequest("POST", "/v1/apps/leases/recover", bytes.NewReader(raw))
		r.SetPathValue("operation", "recover")
		w := httptest.NewRecorder()
		s.appLease(w, r)
		var result struct {
			Handled bool
			PID     int
		}
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &result) != nil {
			t.Fatal(w.Code, w.Body.String())
		}
		return result.Handled, result.PID
	}
	if handled, cleaned := call(); !handled || cleaned != 0 {
		t.Fatal("disturbed another live host")
	}
	record.Owner = leaseIdentity{stopped, "old"}
	write(".json", record)
	write(".child.json", leaseIdentity{stopped, "old"})
	if handled, _ := call(); handled {
		t.Fatal("legacy recovery must verify historical leases")
	}
	write(".child.json", appChildRecord{leaseIdentity{stopped, "old"}, true})
	if handled, cleaned := call(); !handled || cleaned != int(stopped) {
		t.Fatal("orphan not cleaned")
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatal(err)
	}
}
