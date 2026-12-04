package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestStreamProjectsToolsAndMatchesProgress(t *testing.T) {
	var op operation
	if err := json.Unmarshal([]byte(`{"method":"tools/list","id":2,"params":{"_meta":{"progressToken":"p"}}}`), &op); err != nil {
		t.Fatal(err)
	}
	data := "event: message\ndata: " + `{"method":"notifications/progress","params":{"progressToken":"other","progress":10}}` + "\n\n" +
		"data: " + `{"method":"notifications/progress","params":{"progressToken":"p","progress":3}}` + "\n\n" +
		"data: " + `{"id":2,"result":{"tools":[{"name":"allowed"},{"name":"private"}]}}` + "\n\n"
	w := httptest.NewRecorder()
	got, err := streamReply(w, strings.NewReader(data), op, grant{Tools: []string{"allowed"}})
	if err != nil || got != "ok" || strings.Contains(w.Body.String(), "private") || strings.Contains(w.Body.String(), "other") || !strings.Contains(w.Body.String(), "progress") || !strings.Contains(w.Body.String(), "allowed") {
		t.Fatalf("unexpected projection %s %v %s", got, err, w.Body.String())
	}
	if outcome, err := streamReply(httptest.NewRecorder(), strings.NewReader("data: {}\n\n"), op, grant{}); err == nil || outcome != "unknown" {
		t.Fatal("truncated stream must have an unknown outcome")
	}
}

func TestCapacityReleasedAndCancellationScoped(t *testing.T) {
	var active activeCalls
	ctx, done, err := active.start(context.Background(), "first", json.RawMessage("1"), "org", "a")
	if err != nil {
		t.Fatal(err)
	}
	active.cancel("second", json.RawMessage("1"))
	if ctx.Err() != nil {
		t.Fatal("foreign binding canceled request")
	}
	releases := []func(){done}
	for i := 1; i < 8; i++ {
		_, release, err := active.start(context.Background(), "first", nil, "org", "a")
		if err != nil {
			t.Fatal(err)
		}
		releases = append(releases, release)
	}
	if _, _, err := active.start(context.Background(), "first", nil, "org", "a"); err == nil {
		t.Fatal("missing employee limit")
	}
	active.cancel("first", json.RawMessage("1"))
	if ctx.Err() == nil {
		t.Fatal("expected cancellation")
	}
	for _, release := range releases {
		release()
	}
	if len(active.counts) != 0 || len(active.calls) != 0 {
		t.Fatal("leaked capacity")
	}
}

func TestReceiptRecoveryDoesNotRepeatTool(t *testing.T) {
	fail := true
	delivered := 0
	control := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/internal/server-apps/finish" {
			t.Errorf("unexpected call: %s", r.URL.Path)
		}
		if fail {
			http.Error(w, "unavailable", 503)
			return
		}
		var got receipt
		if err := json.NewDecoder(r.Body).Decode(&got); err != nil || got.Outcome != "ok" {
			t.Error("lost receipt outcome")
		}
		delivered++
	}))
	defer control.Close()
	dir := t.TempDir()
	g := gateway{control: control.URL, client: control.Client(), receipts: dir}
	r := receipt{"audit-1", "ok"}
	if err := g.saveReceipt(r); err != nil {
		t.Fatal(err)
	}
	if g.deliver(r) {
		t.Fatal("expected outage")
	}
	file := filepath.Join(dir, "audit-1.json")
	past := time.Now().Add(-3 * time.Minute)
	if err := os.Chtimes(file, past, past); err != nil {
		t.Fatal(err)
	}
	fail = false
	restarted := gateway{control: control.URL, client: control.Client(), receipts: dir}
	restarted.recoverReceipts()
	restarted.recoverReceipts()
	if delivered != 1 {
		t.Fatal("expected exactly one confirmed receipt")
	}
	if _, err := os.Stat(file); !os.IsNotExist(err) {
		t.Fatal("receipt still on disk")
	}
}

func TestDeniedToolReturnsApplicationGuidanceBeforeForwarding(t *testing.T) {
	control := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/internal/server-apps/authorize" {
			t.Errorf("unexpected control path %s", r.URL.Path)
		}
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte(`{"code":"tool_access_denied"}`))
	}))
	defer control.Close()
	upstream := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { t.Error("denied call reached adapter") }))
	defer upstream.Close()
	g := gateway{control: control.URL, client: control.Client(), upstreams: map[string]string{"": upstream.URL}}
	req := httptest.NewRequest("POST", "/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"expense_policy","arguments":{}}}`))
	req.Header.Set("Authorization", "Bearer test")
	w := httptest.NewRecorder()
	g.serve(w, req)
	var response struct {
		ID     int
		Result struct {
			IsError bool
			Content []struct{ Text string }
		}
	}
	if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil || response.ID != 4 || !response.Result.IsError || len(response.Result.Content) != 1 || !strings.Contains(response.Result.Content[0].Text, "请向企业管理员申请") {
		t.Fatalf("unexpected MCP denial: %s", w.Body)
	}
}
