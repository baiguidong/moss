package main

import (
	"encoding/json"
	"errors"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestBackgroundScopes(t *testing.T) {
	now := time.Now()
	cpu := 1.0
	rows := []processRow{{PID: 10, Started: "root", CPUSeconds: &cpu}, {PID: 11, PPID: 10, Started: "child"}, {PID: 20, Started: "extra"}, {PID: 21, PPID: 20, Started: "helper"}, {PID: 99, Started: "unrelated"}}
	count := 0
	s := service{instance: "sample", sample: func() ([]processRow, error) { count++; return rows, nil }, hosts: map[string]*hostScope{}, lastUse: now}
	mux := s.routes()
	check := func(method, path, body string, code int) *httptest.ResponseRecorder {
		t.Helper()
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
		if w.Code != code {
			t.Fatalf("%s %s: %d %s", method, path, w.Code, w.Body.String())
		}
		return w
	}
	var contract struct{ Paths map[string]map[string]any }
	b, err := os.ReadFile("openapi.json")
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(b, &contract); err != nil {
		t.Fatal(err)
	}
	for path, ops := range contract.Paths {
		for method := range ops {
			route := strings.ReplaceAll(path, "{host}", "one")
			_, pattern := mux.Handler(httptest.NewRequest(strings.ToUpper(method), route, nil))
			if pattern != strings.ToUpper(method)+" "+path {
				t.Fatal("unregistered contract operation", method, path)
			}
		}
	}
	check("GET", "/v1/health", "", 200)
	const register = "/v1/resources/targets/one"
	const query = "/v1/resources/snapshot?host=one&since=0"
	check("GET", query, "", 404)
	check("PUT", register, `{"rootPid":0}`, 400)
	check("PUT", register, `{"rootPid":10,"pids":[-1]}`, 400)
	check("PUT", register, `{"rootPid":10,"pids":[20]}`, 204)
	check("PUT", "/v1/resources/targets/two", `{"rootPid":20}`, 204)
	if w := check("GET", query, "", 503); !strings.Contains(w.Body.String(), "sample_unavailable") {
		t.Fatal(w.Body.String())
	}
	s.hosts["one"].err = errors.New("OS sampler failed")
	if w := check("GET", query, "", 503); !strings.Contains(w.Body.String(), "sampling_failed") {
		t.Fatal(w.Body.String())
	}
	s.collect(now, time.Minute)
	second := 2.0
	rows[0].CPUSeconds = &second
	s.collect(now.Add(time.Second), time.Minute)
	if count != 2 {
		t.Fatal("expected a single system enumeration per tick")
	}
	var data struct {
		snapshot
		History []snapshot
	}
	w := check("GET", query, "", 200)
	if err = json.Unmarshal(w.Body.Bytes(), &data); err != nil {
		t.Fatal(err)
	}
	if len(data.History) != 1 || len(data.Processes) != 4 {
		t.Fatal(data)
	}
	for _, p := range data.Processes {
		if p.PID == 99 {
			t.Fatal("unrelated process")
		}
		if p.PID == 10 && (p.CPUPercent == nil || *p.CPUPercent != 100) {
			t.Fatal("missing warm CPU", p)
		}
	}
	check("PUT", register, `{"rootPid":10}`, 204)
	rows[1].PPID = 1 // a known child outlives its original parent relationship
	s.collect(now.Add(11*time.Second), time.Minute)
	if len(s.hosts["one"].previous) != 2 {
		t.Fatal("removed extra target still tracked")
	}
	rows[1].Started = "reused"
	s.collect(now.Add(22*time.Second), time.Minute)
	if len(s.hosts["one"].previous) != 1 {
		t.Fatal("reused PID adopted")
	}
	for i := 1; i <= 100; i++ {
		next := now.Add(22*time.Second + time.Duration(i)*10*time.Second)
		s.hosts["one"].renewed = next
		s.collect(next, time.Minute)
	}
	frames := s.hosts["one"].frames
	if len(frames) != 90 || frames[len(frames)-1].SampledAt-frames[0].SampledAt >= 900000 {
		t.Fatal("history not bounded", len(frames))
	}
}

func TestDiagnosticHeartbeatSamplesOnlyRegisteredHost(t *testing.T) {
	now := time.Now()
	cpu := 1.0
	h := &hostScope{root: 10, seeds: map[int]string{10: ""}, renewed: now}
	calls := 0
	s := service{hosts: map[string]*hostScope{"test": h}, sample: func() ([]processRow, error) {
		calls++
		return []processRow{{PID: 10, Started: "host", CPUSeconds: &cpu}, {PID: 11, PPID: 10, Started: "child"}}, nil
	}}
	mux := s.routes()
	beat := func(body string) []hostSample {
		t.Helper()
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("PUT", "/v1/resources/heartbeat/test", strings.NewReader(body)))
		var result []hostSample
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &result) != nil {
			t.Fatal(w.Code, w.Body.String())
		}
		return result
	}
	beat(`{"enabled":true}`)
	s.collect(now, time.Minute)
	s.collect(now.Add(time.Second), time.Minute)
	s.collect(now.Add(3*time.Second), time.Minute)
	if calls != 3 {
		t.Fatal("expected accelerated OS sample", calls)
	}
	if rows := beat(`{"enabled":true}`); len(rows) != 3 || rows[2].SampledAt != now.Add(3*time.Second).UnixMilli() {
		t.Fatal(rows)
	}
	beat(`{"enabled":false}`)
	s.collect(now.Add(5*time.Second), time.Minute)
	if calls != 3 || len(h.diagnostics) != 0 {
		t.Fatal("sampling continued after disable")
	}
}
