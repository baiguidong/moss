//go:build go1.24

package main

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestAppCatalogSnapshot(t *testing.T) {
	svc := &service{home: t.TempDir()}
	dir := filepath.Join(svc.home, "apps", "fixture.good")
	active := filepath.Join(dir, "versions", "1.2.3")
	if err := os.MkdirAll(active, 0700); err != nil {
		t.Fatal(err)
	}
	for name, data := range map[string]string{"current.json": `{"version":"1.2.3"}`, "versions/1.2.3/app.moss.json": "{}"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	r := httptest.NewRequest("POST", "/", strings.NewReader(`[{"id":"fixture.good","version":"1.0.0"},{"id":"fixture.absent","version":"1.0.0","present":true},{"id":"../outside","version":"1.0.0"}]`))
	w := httptest.NewRecorder()
	svc.catalogSnapshot(w, r)
	var rows []catalogItem
	if err := json.Unmarshal(w.Body.Bytes(), &rows); err != nil || len(rows) != 2 || rows[0].Version != "1.2.3" || !rows[0].Present || rows[1].Present {
		t.Fatalf("bad snapshot: %s", w.Body)
	}
}
