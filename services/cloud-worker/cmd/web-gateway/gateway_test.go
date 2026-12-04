package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"moss/cloud-worker/internal/cloudid"
)

func testGateway(t *testing.T) *gateway {
	t.Helper()
	t.Setenv("MOSS_WEB_ORIGIN", "https://portal.test")
	t.Setenv("MOSS_WEB_AUTH_SERVER", "http://control.test")
	t.Setenv("MOSS_WEB_IMAGE", "personal:test")
	t.Setenv("MOSS_LOCAL_WORKER_ENABLED", "0")
	t.Setenv("MOSS_WEB_IMAGE_ID", "")
	t.Setenv("MOSS_CLOUD_STATE", t.TempDir())
	g, e := openGateway(context.Background())
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(g.close)
	return g
}
func testWorker(t *testing.T, g *gateway, h http.HandlerFunc) {
	t.Helper()
	srv := httptest.NewUnstartedServer(h)
	srv.TLS = &tls.Config{ClientAuth: tls.RequireAnyClientCert}
	srv.StartTLS()
	t.Cleanup(srv.Close)
	ca := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: srv.Certificate().Raw})
	if _, e := g.db.Exec("INSERT INTO workers VALUES('one',?,?,1,1)", srv.URL, string(ca)); e != nil {
		t.Fatal(e)
	}
}
func TestConcurrentPlacementAndLease(t *testing.T) {
	g := testGateway(t)
	if other, e := openGateway(context.Background()); e == nil {
		other.close()
		t.Fatal("second controller acquired live lease")
	}
	testWorker(t, g, func(w http.ResponseWriter, _ *http.Request) { respond(w, 200, object{"protocol": 1, "capacity": 1}) })
	const count = 24
	var wg sync.WaitGroup
	owners := make(chan string, count)
	for i := 0; i < count; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			owner := cloudid.Key("org", fmt.Sprint(i%3))
			if _, e := g.place(context.Background(), owner); e == nil {
				owners <- owner
			}
		}()
	}
	wg.Wait()
	close(owners)
	winners := map[string]int{}
	for owner := range owners {
		winners[owner]++
	}
	if len(winners) != 1 {
		t.Fatal("capacity oversubscribed", winners)
	}
	for owner, n := range winners {
		if n != count/3 {
			t.Fatal("inconsistent placement", owner, n)
		}
		if _, e := g.db.Exec("UPDATE workers SET accepting=0"); e != nil {
			t.Fatal(e)
		}
		if _, e := g.place(context.Background(), owner); e != nil {
			t.Fatal("lost pinned placement", e)
		}
	}
}
func TestProxyRoutesAndMixedVersionAssets(t *testing.T) {
	g := testGateway(t)
	g.renderer = t.TempDir()
	t.Setenv("MOSS_WEB_PREVIEW_DOMAIN", "preview.test")
	if e := os.Mkdir(filepath.Join(g.renderer, "assets"), 0755); e != nil {
		t.Fatal(e)
	}
	if e := os.WriteFile(filepath.Join(g.renderer, "assets", "new.js"), []byte("gateway-asset"), 0644); e != nil {
		t.Fatal(e)
	}
	resource := randomID(32)
	oauth := randomID(32)
	port := "0123456789abcdef0123456789abcdef0123456789abcdef"
	keys := map[string]string{"resource": resource, "oauth": oauth, "port": port}
	testWorker(t, g, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/route" {
			var in struct{ Key, Kind string }
			_ = json.NewDecoder(r.Body).Decode(&in)
			respond(w, 200, object{"found": in.Key == cloudid.Digest(keys[in.Kind])})
			return
		}
		if r.Header.Get("Authorization") != "" || r.Header.Get("X-Moss-Control") != "" {
			t.Error("browser credentials forwarded")
		}
		w.Header().Set("Set-Cookie", "moss_cloud=private")
		fmt.Fprint(w, r.URL.RequestURI()+" "+r.Host+" "+r.Header.Get("Cookie"))
	})
	list, e := nodes(g.db)
	if e != nil {
		t.Fatal(e)
	}
	sctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	g.sessions["browser"] = &session{node: list[0], cookie: "moss_cloud=worker", expires: time.Now().Add(time.Hour), ctx: sctx, cancel: cancel}
	for _, tc := range []struct{ host, path, want string }{
		{"portal.test", "/assets/new.js", "gateway-asset"},
		{"portal.test", "/assets/old.js?generation=7", "/assets/old.js?generation=7 portal.test moss_cloud=worker"},
		{"portal.test", "/_moss/resource/" + resource + "/file", "/_moss/resource/" + resource + "/file portal.test "},
		{"portal.test", "/api/oauth/callback?state=" + oauth, "/api/oauth/callback?state=" + oauth + " portal.test "},
		{port + ".preview.test", "/api/auth", "/api/auth " + port + ".preview.test "},
	} {
		r := httptest.NewRequest("GET", tc.path, nil)
		r.Host = tc.host
		r.Header.Set("Cookie", "moss_cloud=browser")
		r.Header.Set("Authorization", "Bearer secret")
		r.Header.Set("X-Moss-Control", "private")
		w := httptest.NewRecorder()
		g.ServeHTTP(w, r)
		if w.Code != 200 || w.Body.String() != tc.want || w.Header().Get("Set-Cookie") != "" {
			t.Errorf("%s: %d %q", tc.path, w.Code, w.Body.String())
		}
	}
}
