package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestShellVerificationAndRetry(t *testing.T) {
	s, q := testShell(t)
	task, code := s.shells.reserve(s.instance, "one", q)
	if code != "" {
		t.Fatal(code)
	}
	task.row.Status = "running"
	var attempt atomic.Int32
	var empty atomic.Bool
	exit := make(chan struct{})
	done := make(chan struct{})
	unit := &shellUnit{
		wait: func() (int, string) { <-exit; return 0, "" },
		empty: func() (bool, error) {
			if attempt.CompareAndSwap(0, 1) {
				return false, errors.New("verification unavailable")
			}
			return empty.Load(), nil
		},
		terminate: func(force bool) error {
			if attempt.Add(1) == 2 {
				return os.ErrPermission
			}
			empty.Store(true)
			close(exit)
			return nil
		},
		close: func() { close(done) },
	}
	go s.shells.supervise(task, unit, 0, 1000)
	target := shellQuery{ID: q.ID, Instance: s.instance}
	for _, want := range []string{"unknown", "stop_failed", "stopped", "stopped"} {
		_, data := shellCall(s, "stop", "one", target)
		var row shellRecord
		if json.Unmarshal(data, &row) != nil || row.Status != want || row.Confirmed != (want == "stopped") ||
			!row.Confirmed && (row.Error == "" || row.End != 0) {
			t.Fatalf("want %s: %s", want, data)
		}
	}
	<-done
	if attempt.Load() != 3 {
		t.Fatal("repeated termination after confirmation")
	}
}

func TestShellVerificationAfterSignal(t *testing.T) {
	for _, persistent := range []bool{false, true} {
		t.Run(strconv.FormatBool(persistent), func(t *testing.T) {
			s, q := testShell(t)
			task, code := s.shells.reserve(s.instance, "one", q)
			if code != "" {
				t.Fatal(code)
			}
			task.row.Status = "running"
			exited, done := make(chan struct{}), make(chan struct{})
			var allow atomic.Bool
			var signals, checks atomic.Int32
			unit := &shellUnit{
				wait: func() (int, string) { <-exited; return 143, "terminated" },
				terminate: func(bool) error {
					if signals.Add(1) == 1 {
						close(exited)
					}
					return nil
				},
				empty: func() (bool, error) {
					if signals.Load() == 0 {
						return false, nil
					}
					if checks.Add(1) < 3 || persistent && !allow.Load() {
						return false, os.ErrPermission
					}
					return true, nil
				},
				close: func() { close(done) },
			}
			go s.shells.supervise(task, unit, 0, 1000)
			target := shellQuery{ID: q.ID, Instance: s.instance}
			_, data := shellCall(s, "stop", "one", target)
			var row shellRecord
			if err := json.Unmarshal(data, &row); err != nil {
				t.Fatal(err)
			}
			if persistent {
				if row.Status != "unknown" || row.Confirmed || row.End != 0 || row.Error == "" {
					t.Fatalf("persistent failure must remain unknown: %s", data)
				}
				allow.Store(true)
				_, data = shellCall(s, "stop", "one", target)
				if err := json.Unmarshal(data, &row); err != nil {
					t.Fatal(err)
				}
			}
			if !row.Confirmed || row.Status != "stopped" || signals.Load() != 1 || checks.Load() < 3 {
				t.Fatalf("expected one signal then verified exit: %s", data)
			}
			<-done
		})
	}
}

func TestShellShutdownWithDescendants(t *testing.T) {
	s, q := testShell(t)
	if code, data := shellCall(s, "start", "one", q); code != 200 {
		t.Fatalf("start: %d %s", code, data)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 7*time.Second)
	defer cancel()
	s.shells.shutdown(ctx)
	_, data := shellCall(s, "get", "one", shellQuery{ID: q.ID, Instance: s.instance})
	var row shellRecord
	if json.Unmarshal(data, &row) != nil || !row.Confirmed || row.StopReason != "shutdown" {
		t.Fatalf("shutdown: %s", data)
	}
}

func TestShellReservationIsAtomicAndCanBeCancelled(t *testing.T) {
	s, q := testShell(t)
	var accepted atomic.Int32
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, code := s.shells.reserve(s.instance, "one", q)
			if code == "" {
				accepted.Add(1)
			} else if code != "replay" {
				t.Error(code)
			}
		}()
	}
	wg.Wait()
	if accepted.Load() != 1 {
		t.Fatal("duplicate reservations")
	}
	task := s.shells.tasks[shellKey("one", q.ID)]
	s.shells.stop(task, "user")
	if s.shells.start(task, q) != nil || !task.row.Confirmed || task.row.PID != 0 {
		t.Fatal("spawned after cancelled reservation")
	}
	if _, err := os.Stat(q.Output); !os.IsNotExist(err) {
		t.Fatal("created output before ownership")
	}
}

func TestShellFixture(t *testing.T) {
	switch os.Getenv("MOSS_SHELL_TEST") {
	case "parent":
		cmd := exec.Command(os.Args[0], "-test.run=^TestShellFixture$")
		cmd.Env = append(os.Environ(), "MOSS_SHELL_TEST=writer")
		cmd.Stdout = os.Stdout
		if err := cmd.Start(); err != nil {
			t.Fatal(err)
		}
		os.Exit(0)
	case "writer":
		for i := 0; i < 250; i++ {
			os.Stdout.WriteString("tick\n")
			time.Sleep(30 * time.Millisecond)
		}
		os.Exit(0)
	}
}

func testShell(t *testing.T) (*service, shellLaunch) {
	t.Helper()
	dir := t.TempDir()
	store, err := newShellStore(filepath.Join(dir, "tasks"))
	if err != nil {
		t.Fatal(err)
	}
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	return &service{instance: "test", shells: store}, shellLaunch{
		ID: "testtask", Agent: "root", Request: "request", Binary: exe, Cwd: dir,
		Output: filepath.Join(dir, "testtask.output"), Background: true, Description: "Test command",
		Fingerprint: strings.Repeat("a", 64), Resource: strings.Repeat("b", 64), MaxOutput: 1 << 20,
		Args: []string{"-test.run=^TestShellFixture$"},
		Env:  map[string]string{"MOSS_SHELL_TEST": "parent", "MOSS_SECRET": "never-persist", "GORACE": "atexit_sleep_ms=0", "SystemRoot": os.Getenv("SystemRoot")},
	}
}

func shellCall(s *service, op, session string, body any) (int, []byte) {
	data, _ := json.Marshal(body)
	req := httptest.NewRequest("POST", "/v1/shells/"+op, bytes.NewReader(data))
	req.Header.Set("X-Moss-Owner", session)
	rec := httptest.NewRecorder()
	s.routes().ServeHTTP(rec, req)
	return rec.Code, rec.Body.Bytes()
}

func TestShellRootExitsFirst(t *testing.T) {
	s, q := testShell(t)
	if code, data := shellCall(s, "start", "one", q); code != 200 {
		t.Fatalf("start: %d %s", code, data)
	}
	target := shellQuery{ID: q.ID, Instance: "test", Agent: "root"}
	defer shellCall(s, "stop", "one", target)
	deadline := time.Now().Add(5 * time.Second)
	for {
		info, err := os.Stat(q.Output)
		if err == nil && info.Size() >= 35 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("descendant never wrote output")
		}
		time.Sleep(20 * time.Millisecond)
	}
	if _, data := shellCall(s, "get", "one", target); !bytes.Contains(data, []byte(`"status":"running"`)) {
		t.Fatalf("premature exit: %s", data)
	} else {
		var live shellRecord
		if err := json.Unmarshal(data, &live); err != nil {
			t.Fatal(err)
		}
		t.Logf("root exited, child still writing in %s", live.Unit)
	}
	if code, _ := shellCall(s, "stop", "two", target); code != 404 {
		t.Fatal("cross-session stop")
	}
	if code, _ := shellCall(s, "stop", "one", shellQuery{ID: q.ID, Instance: "test", Agent: "other"}); code != 404 {
		t.Fatal("cross-agent stop")
	}
	if code, _ := shellCall(s, "stop", "one", shellQuery{ID: q.ID, Instance: "old"}); code != 409 {
		t.Fatal("stale instance")
	}
	if code, data := shellCall(s, "start", "two", q); code != 409 || bytes.Contains(data, []byte(q.ID)) {
		t.Fatalf("resource leak: %d %s", code, data)
	}
	if _, data := shellCall(s, "start", "one", q); !bytes.Contains(data, []byte(`"disposition":"replay"`)) {
		t.Fatalf("retry: %s", data)
	}
	var wg sync.WaitGroup
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			code, data := shellCall(s, "stop", "one", target)
			var result shellRecord
			if code != 200 || json.Unmarshal(data, &result) != nil || result.Status != "stopped" || !result.Confirmed {
				t.Errorf("stop: %d %s", code, data)
			}
		}()
	}
	wg.Wait()
	a, _ := os.Stat(q.Output)
	time.Sleep(150 * time.Millisecond)
	b, _ := os.Stat(q.Output)
	if a.Size() != b.Size() {
		t.Fatal("descendant is still writing after confirmed stop")
	}
	f := filepath.Join(s.shells.dir, shellKey("one", q.ID)+".json")
	data, err := os.ReadFile(f)
	if err != nil || bytes.Contains(data, []byte("never-persist")) || bytes.Contains(data, []byte("TestShellFixture")) {
		t.Fatal("receipt missing or contains launch details")
	}
	reloaded, err := newShellStore(s.shells.dir)
	if err != nil || reloaded.tasks[shellKey("one", q.ID)].row.Status != "stopped" {
		t.Fatal("lost stop history")
	}
}

func TestShellRecoveryDoesNotSignalOldPID(t *testing.T) {
	s, q := testShell(t)
	q.Background = false
	task, code := s.shells.reserve(s.instance, "one", q)
	if code != "" {
		t.Fatal(code)
	}
	task.row.PID = os.Getpid()
	if err := s.shells.publish(task); err != nil {
		t.Fatal(err)
	}
	reloaded, err := newShellStore(s.shells.dir)
	if err != nil {
		t.Fatal(err)
	}
	s.shells, s.instance = reloaded, "another"
	_, data := shellCall(s, "stop", "one", shellQuery{ID: q.ID, Instance: "test"})
	var row shellRecord
	if json.Unmarshal(data, &row) != nil || row.Status != "unknown" || !row.Orphaned || !row.Background || row.Confirmed {
		t.Fatalf("unverified recovery: %s", data)
	}
	q.Request = "retry"
	if _, code := s.shells.reserve(s.instance, "one", q); code != "busy" {
		t.Fatal("unknown task did not block duplicate launch")
	}
}

func TestShellHistoryCursorAndLookup(t *testing.T) {
	s, _ := testShell(t)
	m := s.shells
	for i := 1; i <= 205; i++ {
		id := strconv.Itoa(i)
		m.tasks[id] = &shellTask{row: shellRecord{Session: "one", Agent: "root", ID: id,
			Background: true, Version: uint64(i), Confirmed: true, End: time.Now().UnixMilli()}}
	}
	m.tasks["live"] = &shellTask{row: shellRecord{Session: "one", ID: "live", Background: true, Version: 206}}
	m.revision = 206
	page := m.snapshot(s.instance, "one", shellQuery{History: true})
	if len(page.Tasks) != 201 || page.Tasks[0].ID != "live" || !page.More {
		t.Fatal("lost active task or missing next page")
	}
	next := m.snapshot(s.instance, "one", shellQuery{History: true, BeforeVersion: page.Tasks[200].Version})
	if next.More || len(next.Tasks) != 5 || next.Tasks[4].ID != "1" {
		t.Fatal("lost history or duplicated tasks across pages")
	}
	_, data := shellCall(s, "list", "one", shellQuery{History: true, ID: "1", Agent: "root"})
	var result shellSnapshot
	if json.Unmarshal(data, &result) != nil || len(result.Tasks) != 1 || result.Tasks[0].ID != "1" {
		t.Fatalf("lookup: %s", data)
	}
}
