package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// Exercise the browser-facing routes with real SQLite state and a mutual-TLS worker.
func TestMobileSessionSurvivesRestartAndExpiry(t *testing.T) {
	g := testGateway(t)
	var rotations, logins atomic.Int32
	var offline, revoked atomic.Bool
	issuer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/oidc/token":
			if offline.Load() {
				http.Error(w, "offline", 503)
				return
			}
			count := rotations.Load()
			if r.FormValue("grant_type") == "refresh_token" {
				if revoked.Load() || r.FormValue("refresh_token") != fmt.Sprintf("grant-%d", count) {
					respond(w, 400, object{"error": "invalid_grant"})
					return
				}
				count = rotations.Add(1)
			}
			respond(w, 200, object{"access_token": "access", "expires_in": 3600, "refresh_token": fmt.Sprintf("grant-%d", count), "refresh_token_expires_in": 86400, "session_expires_in": 172800})
		case "/api/v1/auth/me":
			respond(w, 200, object{"user": object{"id": "user"}, "organization": object{"id": "org"}})
		case "/api/v1/hosts":
			respond(w, 200, object{"hosts": []any{}})
		case "/oidc/revoke":
			revoked.Store(true)
			respond(w, 200, object{})
		default:
			t.Errorf("unexpected auth route %s", r.URL.Path)
		}
	}))
	defer issuer.Close()
	t.Setenv("MOSS_WEB_AUTH_SERVER", issuer.URL)
	g.auth = issuer.URL
	var lost atomic.Bool
	testWorker(t, g, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/healthz":
			respond(w, 200, object{"protocol": 1, "capacity": 1})
		case "/api/desktop/login":
			logins.Add(1)
			lost.Store(false)
			w.Header().Set("Set-Cookie", "moss_cloud=worker")
			respond(w, 200, object{})
		case "/api/auth":
			respond(w, 200, object{"authenticated": !lost.Load() && r.Header.Get("Cookie") == "moss_cloud=worker"})
		case "/api/logout":
			respond(w, 200, object{"ok": true})
		}
	})
	g.pending["state"] = oidcLogin{"verifier", "/m", time.Now().Add(time.Minute)}
	w := httptest.NewRecorder()
	g.ServeHTTP(w, httptest.NewRequest("GET", "/api/oidc/callback?state=state&code=code", nil))
	cookies := w.Result().Cookies()
	if w.Code != 303 || len(cookies) != 1 || cookies[0].MaxAge != 172800 || !cookies[0].HttpOnly || !cookies[0].Secure {
		t.Fatalf("mobile login status %d", w.Code)
	}
	cookie := cookies[0]
	g.close()
	g, err := openGateway(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer g.close()
	call := func(method, path string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, nil)
		r.Header.Set("Origin", g.origin)
		r.AddCookie(cookie)
		w := httptest.NewRecorder()
		g.ServeHTTP(w, r)
		return w
	}
	offline.Store(true)
	if w := call("GET", "/api/auth"); w.Code != 503 {
		t.Fatal("issuer outage did not permit retry", w.Code)
	}
	offline.Store(false)
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			w := call("GET", "/api/auth")
			if w.Code != 200 || w.Body.String() != "{\"authenticated\":true}\n" {
				t.Error("restore failed", w.Code)
			}
		}()
	}
	wg.Wait()
	if rotations.Load() != 1 || logins.Load() != 2 {
		t.Fatalf("restore rotated %d times, worker logins %d", rotations.Load(), logins.Load())
	}
	g.sessions[cookie.Value].expires = time.Now().Add(-time.Second)
	if w := call("GET", "/api/auth"); w.Code != 200 || rotations.Load() != 2 {
		t.Fatal("access expiry", w.Code)
	}
	lost.Store(true)
	if w := call("GET", "/api/auth"); w.Code != 200 || rotations.Load() != 3 {
		t.Fatal("worker restart", w.Code)
	}
	if w := call("POST", "/api/logout"); w.Code != 200 || !revoked.Load() {
		t.Fatal("logout did not revoke")
	}
	if w := call("GET", "/api/auth"); w.Code != 200 || !strings.Contains(w.Body.String(), "\"authenticated\":false") {
		t.Fatal("logged out cookie still active")
	}
}
