package main

import (
	"bytes"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestPairOnceAndRequireClientIdentity(t *testing.T) {
	server := httptest.NewTLSServer(http.NotFoundHandler())
	defer server.Close()
	cert := server.Certificate()
	w := &worker{dir: t.TempDir(), bound: make(chan binding, 1)}
	if err := os.WriteFile(filepath.Join(w.dir, "pair-code"), []byte("once"), 0600); err != nil {
		t.Fatal(err)
	}
	pair := func(code string) int {
		b, _ := json.Marshal(map[string]string{"code": code, "origin": "https://cloud.test", "control": "https://cloud.test", "certificate": string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: cert.Raw}))})
		r := httptest.NewRequest("POST", "https://worker/v1/pair", bytes.NewReader(b))
		res := httptest.NewRecorder()
		w.ServeHTTP(res, r)
		return res.Code
	}
	if pair("wrong") != 403 || pair("once") != 204 || pair("once") != 409 {
		t.Fatal("pairing did not enforce one-shot ownership")
	}
	if !bytes.Equal(w.peer, cert.Raw) {
		t.Fatal("wrong pinned identity")
	}
	r := httptest.NewRequest("GET", "https://worker/healthz", nil)
	r.TLS = &tls.ConnectionState{}
	res := httptest.NewRecorder()
	w.ServeHTTP(res, r)
	if res.Code != 403 {
		t.Fatal("accepted anonymous request")
	}
}

func TestJoinKeepsLegacyBinding(t *testing.T) {
	controller := httptest.NewTLSServer(http.NotFoundHandler())
	defer controller.Close()
	ca := string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: controller.Certificate().Raw}))
	dir := t.TempDir()
	saved, _ := json.Marshal(binding{Certificate: ca, Control: controller.URL, Origin: controller.URL})
	file := filepath.Join(dir, "binding.json")
	if err := os.WriteFile(file, saved, 0600); err != nil {
		t.Fatal(err)
	}
	makeTicket := func(control string) string {
		data, _ := json.Marshal(joinTicket{Origin: control, CA: ca, Secret: strings.Repeat("a", 43)})
		return base64.RawURLEncoding.EncodeToString(data)
	}
	if err := join(dir, makeTicket(controller.URL)); err != nil {
		t.Fatal(err)
	}
	if err := join(dir, makeTicket("https://other.test")); err == nil {
		t.Fatal("accepted different controller")
	}
	after, err := os.ReadFile(file)
	if err != nil || !bytes.Equal(saved, after) {
		t.Fatal("legacy binding changed")
	}
}
