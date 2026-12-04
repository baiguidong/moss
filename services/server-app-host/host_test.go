package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestPackageIntegrity(t *testing.T) {
	var wire bytes.Buffer
	w := zip.NewWriter(&wire)
	entry, err := w.Create("server.mjs")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = entry.Write([]byte("export {}")); err != nil {
		t.Fatal(err)
	}
	if err = w.Close(); err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256(wire.Bytes())
	a := artifact{"https://example.org/clock.zip", int64(wire.Len()), hex.EncodeToString(sum[:])}
	if b, err := unpack(a, wire.Bytes()); err != nil || string(b) != "export {}" {
		t.Fatal("valid package", err)
	}
	wire.Bytes()[0] ^= 1
	if _, err = unpack(a, wire.Bytes()); err == nil {
		t.Fatal("accepted checksum mismatch")
	}
}

func TestMissingPlanDoesNotTouchDocker(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, `{"message":"unavailable"}`) }))
	defer server.Close()
	h := &host{planURL: server.URL, http: server.Client()}
	if err := h.converge(context.Background(), "", nil, false); err == nil {
		t.Fatal("invalid plan accepted")
	}
	req := httptest.NewRequest("POST", "/sync/00000000-0000-4000-8000-000000000001", nil)
	res := httptest.NewRecorder()
	h.secret = "test"
	h.ServeHTTP(res, req)
	if res.Code != 403 {
		t.Fatalf("unauthenticated sync: %d", res.Code)
	}
}

func TestRestoreNodeUpgradeJournal(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("production snapshots use GNU cp on Linux")
	}
	s := appStorage(t.TempDir(), "example")
	snapshotDir := filepath.Join(s.backups, "previous-version")
	for _, dir := range []string{s.data, snapshotDir} {
		if err := os.MkdirAll(dir, 0700); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(snapshotDir, "entry"), []byte("old"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(s.data, "entry"), []byte("candidate"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(s.journal, []byte(fmt.Sprintf(`{"backup":%q,"to":"%064d"}`, snapshotDir, 1)), 0600); err != nil {
		t.Fatal(err)
	}
	record, err := s.pending()
	if err != nil {
		t.Fatal(err)
	}
	if err = s.restore(context.Background(), record); err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile(filepath.Join(s.data, "entry"))
	if err != nil || string(b) != "old" {
		t.Fatal("restored data", err)
	}
	if record, err = s.pending(); err != nil || record != nil {
		t.Fatal("journal not cleared", err)
	}
}

func TestLocalImportCanStageWithoutDownload(t *testing.T) {
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	for name, data := range map[string]string{"server.mjs": "export {}", "release.json": `{"id":"example.app"}`} {
		f, err := z.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = f.Write([]byte(data)); err != nil {
			t.Fatal(err)
		}
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	h := &host{root: t.TempDir(), secret: "test"}
	r := httptest.NewRequest("POST", "/packages/import", bytes.NewReader(buf.Bytes()))
	r.Header.Set("Authorization", "Bearer test")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 200 {
		t.Fatalf("import HTTP %d", w.Code)
	}
	sum := sha256.Sum256(buf.Bytes())
	hash := hex.EncodeToString(sum[:])
	dir, err := h.stage(context.Background(), artifact{"moss-upload:" + hash, int64(buf.Len()), hash})
	if err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(dir, "server.mjs"))
	if err != nil || string(data) != "export {}" {
		t.Fatal("uploaded entry mismatch", err)
	}
}
