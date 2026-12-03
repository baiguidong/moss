package main

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestInspectBatch(t *testing.T) {
	original := inspectProcess
	t.Cleanup(func() { inspectProcess = original })
	calls := 0
	inspectProcess = func(q processQuery) inspectedProcess {
		calls++
		if q.PID == 3 {
			return inspectedProcess{PID: q.PID, State: "unavailable"}
		}
		return inspectedProcess{PID: q.PID, State: "missing"}
	}
	for _, body := range []string{"null", "{}", "[]{}", "[" + strings.Repeat(`{"pid":1},`, 256) + `{"pid":1}]`, "[{\"pid\":0}]", "[{\"pid\":3},{\"pid\":1,\"marker\":\"bad\"}]"} {
		w := httptest.NewRecorder()
		inspectProcesses(w, httptest.NewRequest("POST", "/", strings.NewReader(body)))
		if w.Code != 400 || calls != 0 {
			t.Fatalf("invalid input %s: %d, %d probes", body, w.Code, calls)
		}
	}
	w := httptest.NewRecorder()
	inspectProcesses(w, httptest.NewRequest("POST", "/", strings.NewReader(`[{"pid":3},{"pid":1}]`)))
	var rows []inspectedProcess
	if err := json.Unmarshal(w.Body.Bytes(), &rows); err != nil || len(rows) != 2 || rows[0].State != "unavailable" || rows[1].State != "missing" {
		t.Fatal(w.Body.String())
	}
}

func TestLegacyIdentityEncoding(t *testing.T) {
	// FILETIME for 1970-01-01 UTC + 123.4567 milliseconds.
	if got := cimStarted(116444736001234567); got != "621355968001234560" {
		t.Fatal(got)
	}
	const marker = "--moss-app-process=12345678-1234-1234-1234-123456789abc"
	for command, expected := range map[string]bool{
		"node\x00" + marker: true, "node \"" + marker + "\"": true, "node\ufeff" + marker: true,
		"node " + marker + "1": false, "node\u0085" + marker: false, "node x" + marker: false,
	} {
		if hasLeaseMarker(command, marker) != expected {
			t.Error(command)
		}
	}
}
