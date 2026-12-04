package main

import (
	"archive/zip"
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

// An opt-in Linux test. Its state directory must be bind-mounted at the same absolute
// path on the Docker host. The gateway is the disposable test runner itself.
func TestDockerFailedPublication(t *testing.T) {
	root := os.Getenv("MOSS_TEST_APP_STATE")
	if root == "" {
		t.Skip("requires a disposable Docker test runner")
	}
	gateway := os.Getenv("MOSS_TEST_APP_GATEWAY")
	image := os.Getenv("MOSS_TEST_APP_IMAGE")
	if gateway == "" || image == "" || !filepath.IsAbs(root) {
		t.Fatal("missing test runner configuration")
	}
	var idBytes [16]byte
	if _, err := rand.Read(idBytes[:]); err != nil {
		t.Fatal(err)
	}
	id := fmt.Sprintf("%x-%x-%x-%x-%x", idBytes[:4], idBytes[4:6], idBytes[6:8], idBytes[8:10], idBytes[10:])
	releases := map[string][]byte{}
	var plan = []app{}
	const secret = "private-test-control"
	control := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/plan" {
			if r.Header.Get("Authorization") != "Bearer "+secret {
				w.WriteHeader(403)
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"apps": plan})
			return
		}
		payload, ok := releases[r.URL.Path]
		if !ok {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write(payload)
	}))
	defer control.Close()
	makePackage := func(name, js string) artifact {
		t.Helper()
		var buf bytes.Buffer
		z := zip.NewWriter(&buf)
		f, err := z.Create("server.mjs")
		if err != nil {
			t.Fatal(err)
		}
		if _, err = fmt.Fprint(f, js); err != nil {
			t.Fatal(err)
		}
		if err = z.Close(); err != nil {
			t.Fatal(err)
		}
		wire := buf.Bytes()
		sum := sha256.Sum256(wire)
		releases["/"+name] = wire
		return artifact{control.URL + "/" + name, int64(len(wire)), hex.EncodeToString(sum[:])}
	}
	stable := makePackage("stable", `import {createServer} from 'node:http';createServer((req,res)=>res.end('ok')).listen(8080)`)
	bad := makePackage("candidate", `import {writeFileSync} from 'node:fs';import {createServer} from 'node:http';writeFileSync('/data/value','candidate');createServer((req,res)=>res.writeHead(503).end()).listen(8080)`)
	d := engine("/var/run/docker.sock", "moss-host-test-"+id, gateway, image)
	h := host{root: root, engine: d, http: control.Client(), planURL: control.URL + "/plan", secret: secret}
	sync := func(suffix string) int {
		req := httptest.NewRequest("POST", "/sync/"+id+suffix, nil)
		req.Header.Set("Authorization", "Bearer "+secret)
		res := httptest.NewRecorder()
		h.ServeHTTP(res, req)
		return res.Code
	}
	defer func() {
		plan = []app{}
		if sync("") != 200 {
			t.Error("failed to remove test container or network")
		}
	}()
	plan = []app{{ID: id, Artifact: stable, Pending: &bad, Revision: 7}}
	if sync("") != 200 {
		t.Fatal("failed to start stable version")
	}
	data := filepath.Join(root, "data", id, "value")
	if err := os.WriteFile(data, []byte("stable"), 0666); err != nil {
		t.Fatal(err)
	}
	if err := os.Chown(data, 1000, 1000); err != nil {
		t.Fatal(err)
	}
	if sync("/prepare/7") != 503 {
		t.Fatal("unhealthy candidate accepted")
	}
	verify := func(path, want string) {
		b, err := os.ReadFile(path)
		if err != nil || string(b) != want {
			t.Errorf("%s: expected %q, got %q, %v", path, want, b, err)
		}
	}
	verify(data, "stable")
	rejected, err := filepath.Glob(filepath.Join(root, "backups", id, "rejected-*", "value"))
	if err != nil || len(rejected) != 1 {
		t.Fatal("missing rejected candidate data", err)
	}
	verify(rejected[0], "candidate")
	var info struct {
		Config struct{ Labels map[string]string }
		State  struct{ Health struct{ Status string } }
	}
	if err = d.call(t.Context(), "GET", "/containers/moss-app-"+id+"/json", nil, &info); err != nil {
		t.Fatal(err)
	}
	if info.Config.Labels[packageLabel] != stable.SHA256 || info.State.Health.Status != "healthy" {
		t.Fatal("old version did not resume")
	}
}
