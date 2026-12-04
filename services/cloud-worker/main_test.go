package main

import (
	"bytes"
	"crypto/tls"
	"encoding/json"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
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
