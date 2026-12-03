//go:build go1.25

package main

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"os"
	"testing"
)

func TestAppInstallTransaction(t *testing.T) {
	home := t.TempDir()
	root, err := os.OpenRoot(home)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	for _, dir := range []string{"hostd", "apps/demo/versions/1.0.0", "apps/demo/versions/2.0.0"} {
		if err := root.MkdirAll(dir, 0700); err != nil {
			t.Fatal(err)
		}
	}
	for _, version := range []string{"1.0.0", "2.0.0"} {
		if err := writeInstallJSON(root, "apps/demo/versions/"+version+"/app.moss.json", map[string]any{"id": "demo", "version": version}); err != nil {
			t.Fatal(err)
		}
	}
	s := &service{home: home}
	submit := func(q installRequest, status int) installReceipt {
		t.Helper()
		raw, _ := json.Marshal(q)
		w := httptest.NewRecorder()
		s.appInstall(w, httptest.NewRequest("POST", "/v1/apps/installation", bytes.NewReader(raw)))
		if w.Code != status {
			t.Fatalf("%s: %d %s", q.Op, w.Code, w.Body.String())
		}
		var receipt installReceipt
		if status == 200 {
			if err := json.Unmarshal(w.Body.Bytes(), &receipt); err != nil {
				t.Fatal(err)
			}
		}
		return receipt
	}
	one := installRequest{ID: "00000000-0000-0000-0000-000000000001", App: "demo", Op: "activate", Version: "1.0.0", Entry: map[string]any{"id": "demo", "currentVersion": "1.0.0"}}
	if submit(one, 200).Revision != 1 || submit(one, 200).Revision != 1 {
		t.Fatal("duplicate activation changed revision")
	}
	two := one
	two.ID = "00000000-0000-0000-0000-000000000002"
	two.Version = "2.0.0"
	two.Entry = map[string]any{"id": "demo", "currentVersion": "2.0.0"}
	two.ExpectedVersion = "1.0.0"
	two.ExpectedRevision = 1
	two.HasSourceArchive = true
	two.VersionMetadata = map[string]any{"note": "accepted"}
	if err := root.MkdirAll("apps/demo/sources", 0700); err != nil {
		t.Fatal(err)
	}
	if err := root.WriteFile(pendingAppSource(two), []byte("accepted archive"), 0600); err != nil {
		t.Fatal(err)
	}
	// Interrupted between writing the intent and completing the three compatibility files.
	if err := writeInstallJSON(root, installJournal, installIntent{two, appPointer{"2.0.0", 2, 12345}}); err != nil {
		t.Fatal(err)
	}
	if err := recoverAppInstall(s); err != nil {
		t.Fatal(err)
	}
	if archive, err := root.ReadFile("apps/demo/sources/2.0.0.tar.gz"); err != nil || string(archive) != "accepted archive" {
		t.Fatal(err, string(archive))
	}
	var metadata map[string]any
	if err := readInstallJSON(root, "apps/demo/version-metadata/2.0.0.json", &metadata); err != nil || metadata["note"] != "accepted" {
		t.Fatal(err, metadata)
	}
	if replay := submit(two, 200); replay.Revision != 2 || !replay.FilesCommitted {
		t.Fatal("recovery changed revision")
	}
	remove := installRequest{App: "demo", Op: "remove", ID: "00000000-0000-0000-0000-000000000003", ExpectedVersion: "1.0.0", ExpectedRevision: 1, Conditional: true}
	submit(remove, 409)
	remove.ExpectedVersion = "2.0.0"
	remove.ExpectedRevision = 2
	if submit(remove, 200).Revision != 3 {
		t.Fatal("wrong removal revision")
	}
	if _, err := root.Stat("apps/demo"); !os.IsNotExist(err) {
		t.Fatal(err)
	}
}
