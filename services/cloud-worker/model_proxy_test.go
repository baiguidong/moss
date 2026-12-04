package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestModelProxyForwardsOnlyModelCredentials(t *testing.T) {
	router := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.RequestURI() != "/router/v1/responses?stream=true" || r.Header.Get("Authorization") != "Bearer test-key" {
			t.Errorf("invalid upstream URL or credential")
		}
		if r.Header.Get("Cookie") != "" || r.Header.Get("X-Moss-Control") != "" || r.Header.Get("X-Forwarded-For") != "" {
			t.Error("unexpected request header")
		}
		w.Header().Set("Set-Cookie", "private=value")
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(http.StatusCreated)
		_, _ = io.WriteString(w, "data: ok\n\n")
	}))
	defer router.Close()
	target, err := url.Parse(router.URL + "/router")
	if err != nil {
		t.Fatal(err)
	}
	handler := modelHandler(target, router.Client().Transport)
	for _, tc := range []struct {
		path, method, auth string
		status             int
	}{
		{"/v1/responses?stream=true", "POST", "Bearer test-key", 201},
		{"/v1/responses", "POST", "", 401},
		{"/v1/messages", "GET", "Bearer test-key", 404},
		{"/v1/other", "POST", "Bearer test-key", 404},
	} {
		r := httptest.NewRequest(tc.method, tc.path, strings.NewReader("{}"))
		r.Header.Set("Authorization", tc.auth)
		r.Header.Set("Cookie", "private=value")
		r.Header.Set("X-Moss-Control", "private")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != tc.status || w.Header().Get("Set-Cookie") != "" || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%s %s: status %d, headers %v", tc.method, tc.path, w.Code, w.Header())
		}
		if w.Code == 201 && w.Body.String() != "data: ok\n\n" {
			t.Fatal("stream changed")
		}
	}
}
