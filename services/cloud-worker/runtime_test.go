package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/tls"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
)

// Exercise the public worker contract with real HTTP, SQLite and archive files.
// Only Docker Engine and the remote Moss services are replaced.
type engineFixture struct {
	mu             sync.Mutex
	containers     map[string]engineContainer
	volumes        map[string]engineVolume
	networks       map[string]record
	execs          map[string][]string
	failCandidate  bool
	version        string
	releaseVersion string
	image          string
}

func (f *engineFixture) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	path := strings.TrimPrefix(r.URL.Path, "/v1.48")
	parts := strings.Split(strings.Trim(path, "/"), "/")
	arg := func(n int) string {
		if n < len(parts) {
			return parts[n]
		}
		return ""
	}
	var body record
	if strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
		_ = json.NewDecoder(r.Body).Decode(&body)
	}
	write := func(value any) { _ = json.NewEncoder(w).Encode(value) }
	switch {
	case path == "/networks/create":
		name := body.str("Name")
		f.networks[name] = record{"Id": name, "Labels": body["Labels"]}
		write(record{"Id": name})
	case arg(0) == "networks" && arg(2) == "connect":
		w.WriteHeader(200)
	case arg(0) == "networks":
		v, ok := f.networks[arg(1)]
		if !ok {
			http.NotFound(w, r)
			return
		}
		write(v)
	case path == "/volumes/create":
		var labels map[string]string
		data, _ := json.Marshal(body["Labels"])
		_ = json.Unmarshal(data, &labels)
		name := body.str("Name")
		volume := engineVolume{Name: name, Driver: "local", Labels: labels}
		f.volumes[name] = volume
		write(volume)
	case arg(0) == "volumes":
		vol, ok := f.volumes[arg(1)]
		if !ok {
			http.NotFound(w, r)
			return
		}
		if r.Method == "DELETE" {
			delete(f.volumes, arg(1))
			return
		}
		write(vol)
	case path == "/containers/create":
		name := r.URL.Query().Get("name")
		c := engineContainer{ID: name, Image: body.str("Image")}
		payload, _ := json.Marshal(body)
		_ = json.Unmarshal(payload, &c.Config)
		c.NetworkSettings.Networks = map[string]struct{ IPAddress string }{body.obj("HostConfig").str("NetworkMode"): {"127.0.0.1"}}
		mounts, _ := body.obj("HostConfig")["Mounts"].([]any)
		for _, m := range mounts {
			mount := record(m.(map[string]any))
			c.Mounts = append(c.Mounts, struct {
				Type, Name, Destination string
				RW                      bool
			}{"volume", mount.str("Source"), mount.str("Target"), !mount.flag("ReadOnly")})
		}
		f.containers[name] = c
		write(record{"Id": name})
	case arg(0) == "containers":
		id := arg(1)
		c, ok := f.containers[id]
		if !ok {
			http.NotFound(w, r)
			return
		}
		switch arg(2) {
		case "json":
			write(c)
		case "start", "restart":
			if f.failCandidate && strings.HasPrefix(id, "moss-restore-") {
				f.failCandidate = false
				http.Error(w, "boot failed", 500)
				return
			}
			c.State.Running = true
			f.containers[id] = c
		case "stop":
			c.State.Running = false
			f.containers[id] = c
		case "exec":
			raw, _ := body["Cmd"].([]any)
			var cmd []string
			for _, v := range raw {
				cmd = append(cmd, v.(string))
			}
			exec := uuid.NewString()
			f.execs[exec] = cmd
			write(record{"Id": exec})
		case "archive":
			if r.Method == "GET" {
				_, _ = io.WriteString(w, "volume data")
			} else {
				_, _ = io.Copy(io.Discard, r.Body)
			}
		case "update":
		case "":
			if r.Method == "DELETE" {
				delete(f.containers, id)
			}
		default:
			http.NotFound(w, r)
		}
	case arg(0) == "exec":
		if arg(2) == "json" {
			write(record{"ExitCode": 0})
			return
		}
		cmd := f.execs[arg(1)]
		out := ""
		switch cmd[0] {
		case "du":
			out = "12 /volume"
		case "df":
			out = "Filesystem 1024-blocks Used Available Capacity Mounted on\nfs 200000000 0 200000000 0% /"
		case "/usr/local/bin/node":
			out = `{"programDigest":"a","dataSchema":"empty","version":"1.0.0"}`
		case "node":
			if len(cmd) > 3 && strings.Contains(cmd[2], "renameSync") {
				if cmd[3] == "/opt/moss-releases/bootstrap" {
					f.version = "1.0.0"
				} else {
					f.version = f.releaseVersion
				}
			}
		case "readlink":
			out = "/opt/moss-releases/bootstrap"
		}
		frame := make([]byte, 8)
		frame[0] = 1
		binary.BigEndian.PutUint32(frame[4:], uint32(len(out)))
		_, _ = w.Write(append(frame, []byte(out)...))
	case path == "/commit":
		write(record{"Id": f.image})
	case arg(0) == "images" && arg(len(parts)-1) == "json":
		digest, version := f.image, "1.0.0"
		if arg(1) != f.image {
			digest = arg(1)
			version = f.releaseVersion
		}
		write(record{
			"Id":           digest,
			"Os":           "linux",
			"Architecture": "amd64",
			"Config":       record{"Labels": record{"org.opencontainers.image.version": version, "io.moss.web.runtime": "test", "io.moss.web.data-schema": "1"}},
		})
	case arg(0) == "images" && arg(len(parts)-1) == "get":
		_, _ = io.WriteString(w, "image bytes")
	case arg(0) == "images" && r.Method == "DELETE":
	default:
		http.NotFound(w, r)
	}
}
func testTransport(address string) *http.Transport {
	return &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "tcp", address)
	}}
}

func TestOpenIMHostCallback(t *testing.T) {
	requestTarget := func(u url.URL) string {
		u.RawQuery = u.Query().Encode()
		return u.RequestURI()
	}
	store, err := openRuntimeStore(t.TempDir(), 1)
	if err != nil {
		t.Fatal(err)
	}
	defer store.close()
	row, err := store.ensure("org", "owner")
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		if r.URL.Path == "/api/v1/auth/me" {
			_ = json.NewEncoder(w).Encode(record{"user": record{"id": user}, "organization": record{"id": "org"}})
			return
		}
		if user != "owner" || r.Header.Get("X-Moss-Host-Token") != "" {
			t.Error("wrong IM proxy credentials")
		}
		_, _ = io.WriteString(w, requestTarget(*r.URL))
		_, _ = io.Copy(w, r.Body)
	}))
	defer server.Close()
	u := &workerRuntime{computers: &computers{store: store, binding: binding{Control: server.URL}}, control: server.Client()}
	for _, tc := range []struct {
		method, path, user, body string
		status                   int
	}{
		{"POST", "session", "owner", `{"platform_id":7}`, 200},
		{"GET", "directory?limit=2&cursor=next", "owner", "", 200},
		{"POST", "direct-session", "owner", `{"user_id":"other"}`, 200},
		{"POST", "group-session", "owner", `{"user_ids":["a","b"]}`, 200},
		{"POST", "session", "other", "{}", 403},
		{"GET", "session", "owner", "", 404},
		{"POST", "openim-callback", "owner", "{}", 404},
	} {
		r := httptest.NewRequest(tc.method, "/_moss-auth/api/v1/im/"+tc.path, strings.NewReader(tc.body))
		r.Header.Set("Authorization", "Bearer "+tc.user)
		r.Header.Set("X-Moss-Environment", row.str("id"))
		r.Header.Set("X-Moss-Host-Token", row.str("controlToken"))
		w := httptest.NewRecorder()
		wantBody := strings.TrimPrefix(requestTarget(*r.URL), "/_moss-auth") + tc.body
		u.ServeHTTP(w, r)
		if w.Code != tc.status || (w.Code == 200 && w.Body.String() != wantBody) {
			t.Errorf("%s %s = %d %s", tc.method, tc.path, w.Code, w.Body.String())
		}
	}
}

func TestWorkerCloudLifecycle(t *testing.T) {
	root := t.TempDir()
	t.Setenv("MOSS_CLOUD_SNAPSHOTS", filepath.Join(root, "snapshots"))
	store, err := openRuntimeStore(root, 2)
	if err != nil {
		t.Fatal(err)
	}
	defer store.close()
	engine := &engineFixture{
		image:      "sha256:" + strings.Repeat("a", 64),
		containers: map[string]engineContainer{},
		volumes:    map[string]engineVolume{},
		networks:   map[string]record{},
		execs:      map[string][]string{},
	}
	engineServer := httptest.NewServer(engine)
	defer engineServer.Close()
	const owner = "user"
	const origin = "https://cloud.test"
	controlServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/v1/auth/me":
			_ = json.NewEncoder(w).Encode(record{"user": record{"id": owner}, "organization": record{"id": "org"}})
		case "/api/v1/hosts":
			_, _ = io.WriteString(w, `{"hosts":[]}`)
		default:
			http.NotFound(w, r)
		}
	}))
	defer controlServer.Close()
	host := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/internal/status":
			engine.mu.Lock()
			version := engine.version
			engine.mu.Unlock()
			if version == "" {
				version = "1.0.0"
			}
			_ = json.NewEncoder(w).Encode(record{"version": version, "snapshotProtocol": 1, "blockers": []string{}, "automationsPaused": true})
		case "/internal/login":
			_, _ = io.WriteString(w, `{"cookie":"moss_web=host-cookie"}`)
		case "/api/auth":
			_, _ = io.WriteString(w, `{"authenticated":true}`)
		case "/api/ws":
			if r.URL.RequestURI() != "/api/ws" {
				http.Error(w, "invalid Host WS path", 403)
				return
			}
			if r.Header.Get("Cookie") != "moss_web=host-cookie" {
				t.Error("wrong WS credentials")
			}
			conn, rw, err := w.(http.Hijacker).Hijack()
			if err != nil {
				t.Error(err)
				return
			}
			defer conn.Close()
			_, _ = rw.WriteString("HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n")
			_ = rw.Flush()
			_, _ = io.Copy(io.Discard, conn)
		case "/api/files":
			if r.Header.Get("Cookie") != "moss_web=host-cookie" || r.Header.Get("Authorization") != "" {
				t.Error("unexpected host credentials")
			}
			w.Header().Set("Set-Cookie", "secret=value")
			_, _ = io.WriteString(w, `{"proxied":true}`)
		default:
			_, _ = io.WriteString(w, "{}")
		}
	}))
	defer host.Close()
	c, err := newComputers(store, binding{Origin: origin, Control: controlServer.URL})
	if err != nil {
		t.Fatal(err)
	}
	c.engine.http.Transport = testTransport(engineServer.Listener.Addr().String())
	c.client.Transport = testTransport(host.Listener.Addr().String())
	releases, err := newReleases(c, engine.image)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	u := &workerRuntime{
		ctx:       ctx,
		computers: c,
		releases:  releases,
		control:   controlServer.Client(),
		sessions:  map[string]*cloudSession{},
		routes:    map[string]*publicRoute{},
		traffic:   map[string]*trafficGroup{},
	}
	u.snapshots, err = newSnapshots(u)
	if err != nil {
		t.Fatal(err)
	}
	defer u.snapshots.jobs.Wait()
	cookie := ""
	generation := int64(0)
	call := func(method, path string, body any, want int) record {
		t.Helper()
		data, _ := json.Marshal(body)
		r := httptest.NewRequest(method, path, bytes.NewReader(data))
		r.Header.Set("Authorization", "Bearer account")
		r.Header.Set("Origin", origin)
		r.Header.Set("Cookie", cookie)
		r.Header.Set("X-Moss-Generation", fmt.Sprint(generation))
		w := httptest.NewRecorder()
		u.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s = %d: %s", method, path, w.Code, w.Body.String())
		}
		if path == "/api/desktop/login" {
			cookie = w.Result().Cookies()[0].String()
		} else if w.Header().Get("Set-Cookie") != "" {
			t.Fatal("Host cookie escaped")
		}
		var result record
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
			t.Fatalf("%s: %v", path, err)
		}
		return result
	}
	call("POST", "/api/desktop/login", record{}, 200)
	env := call("GET", "/api/auth", nil, 200).obj("environment")
	if env.str("state") != "ready" || env.str("id") != environmentID("org", owner) || env.str("containerId") == "" {
		t.Fatalf("bad environment: %v", env)
	}
	id := env.str("id")
	original := env.str("containerId")
	if !call("GET", "/api/files", nil, 200).flag("proxied") {
		t.Fatal("host proxy missing")
	}
	// Verify that logout interrupts a hijacked connection in both directions.
	router := httptest.NewServer(u)
	ws, err := net.DialTimeout("tcp", router.Listener.Addr().String(), time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer ws.Close()
	ws.SetDeadline(time.Now().Add(4 * time.Second))
	_, err = fmt.Fprintf(ws, "GET /api/ws?generation=0 HTTP/1.1\r\nHost: cloud.test\r\nOrigin: %s\r\nCookie: %s\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n", origin, cookie)
	if err != nil {
		t.Fatal(err)
	}
	upgrade, err := http.ReadResponse(bufio.NewReader(ws), nil)
	if err != nil || upgrade.StatusCode != 101 {
		t.Fatalf("WebSocket handshake failed: %v %v", upgrade, err)
	}
	call("POST", "/api/logout", record{}, 200)
	if _, err = ws.Read(make([]byte, 1)); err != io.EOF {
		t.Fatalf("WebSocket stayed open after logout: %v", err)
	}
	router.Close()
	call("POST", "/api/desktop/login", record{}, 200)
	job := func(input record, route string, wantStatus string) record {
		t.Helper()
		pre := call("POST", "/api/cloud/snapshots/preflight", input, 200)
		input["preflightToken"] = pre.str("token")
		input["requestId"] = uuid.NewString()
		started := call("POST", route, input, 202)
		u.snapshots.jobs.Wait()
		final := call("GET", "/api/cloud/operations/"+started.str("id"), nil, 200)
		if final.str("status") != wantStatus {
			t.Fatalf("operation: %v", final)
		}
		generation = call("GET", "/api/cloud/environment", nil, 200).num("generation")
		again := call("POST", route, input, 202)
		if again.str("id") != started.str("id") {
			t.Fatal("requestId replay duplicated operation")
		}
		return final
	}
	snap := job(record{"action": "create", "name": "captured", "includesDataVolume": true}, "/api/cloud/snapshots", "completed").str("snapshotId")
	restoreRoute := "/api/cloud/snapshots/" + snap + "/restore"
	job(record{"action": "restore", "snapshotId": snap}, restoreRoute, "completed")
	env = call("GET", "/api/auth", nil, 200).obj("environment")
	if generation != 1 || env.str("containerId") == original || !env.flag("automationsPaused") {
		t.Fatalf("bad restore: %v", env)
	}
	generation = 0
	res := call("POST", "/api/write", record{}, 409)
	if res.str("code") != "ENVIRONMENT_CHANGED" {
		t.Fatal(res)
	}
	generation = 1
	before := env.str("containerId")
	// Fail only the next candidate's first start so the original can resume.
	engine.mu.Lock()
	engine.failCandidate = true
	engine.mu.Unlock()
	job(record{"action": "restore", "snapshotId": snap}, restoreRoute, "failed")
	if got := call("GET", "/api/auth", nil, 200).obj("environment"); got.str("containerId") != before || generation != 3 {
		t.Fatalf("rollback: %v", got)
	}
	call("POST", "/v1/stop", record{"id": id}, 200)
	call("POST", "/api/desktop/login", record{}, 200)
	if got := call("GET", "/api/auth", nil, 200).obj("environment"); got.str("containerId") != before {
		t.Fatal("container replaced on restart")
	}
	// Apply a newer image to the existing container after its active
	// request closes and the configured idle interval elapses.
	target := releaseTarget{Image: "sha256:" + strings.Repeat("b", 64), Ref: "moss-webui:2.0.0"}
	engine.mu.Lock()
	engine.releaseVersion = "2.0.0"
	engine.mu.Unlock()
	if err = releases.set(target); err != nil {
		t.Fatal(err)
	}
	leave, err := releases.enter(id)
	if err != nil {
		t.Fatal(err)
	}
	if err = releases.reconcile(ctx); err != nil {
		t.Fatal(err)
	}
	waiting, err := store.get(id)
	if err != nil || waiting.obj("autoUpgrade").str("status") != "waiting" {
		t.Fatal("upgraded during activity")
	}
	leave()
	releases.activityFor(id).last = time.Now().Add(-2 * releases.idle)
	if err = releases.reconcile(ctx); err != nil {
		t.Fatal(err)
	}
	upgraded, err := store.get(id)
	if err != nil || upgraded.str("version") != "2.0.0" || upgraded.str("containerId") != before {
		t.Fatalf("upgrade failed: %v %v", upgraded.public(), err)
	}
	dir, _ := u.snapshots.dir(id, snap)
	if err = os.WriteFile(filepath.Join(dir, "image.tar"), []byte("corrupt"), 0600); err != nil {
		t.Fatal(err)
	}
	call("POST", "/api/cloud/snapshots/preflight", record{"action": "restore", "snapshotId": snap}, 503)
	if got := call("GET", "/api/auth", nil, 200).obj("environment"); got.str("containerId") != before {
		t.Fatal("corrupt archive changed live environment")
	}
}
func TestStoreOwnershipAndWorkerRestart(t *testing.T) {
	dir := t.TempDir()
	s, err := openRuntimeStore(dir, 1)
	if err != nil {
		t.Fatal(err)
	}
	if other, err := openRuntimeStore(dir, 1); err == nil {
		other.close()
		t.Fatal("concurrent writer accepted")
	}
	r, err := s.ensure("org", "user")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.ensure("org", "other"); err == nil {
		t.Fatal("capacity exceeded")
	}
	s.close()
	s, err = openRuntimeStore(dir, 1)
	if err != nil {
		t.Fatal(err)
	}
	defer s.close()
	got, err := s.ensure("org", "user")
	if err != nil || got.str("controlToken") != r.str("controlToken") {
		t.Fatal("lost environment")
	}
	if err = verifyLabels(map[string]string{}, map[string]string{"org": ""}); err == nil {
		t.Fatal("accepted missing owner label")
	}
	if !newerVersion("1.10.0", "1.9.0") || newerVersion("1.0.0", "2.0.0") || newerVersion("1.0.0", "dev") {
		t.Fatal("version ordering")
	}
	if _, err = s.get("missing"); err == nil || errors.Is(err, context.Canceled) {
		t.Fatal("missing record accepted")
	}
}

func TestPairedRuntimeStartsWithoutNode(t *testing.T) {
	// Darwin limits Unix socket paths to 104 bytes.
	root, err := os.MkdirTemp("/tmp", "moss-worker-")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.RemoveAll(root) })
	t.Setenv("MOSS_CLOUD_STATE", root)
	t.Setenv("MOSS_CLOUD_SNAPSHOTS", filepath.Join(root, "snapshots"))
	t.Setenv("MOSS_WEB_IMAGE", "moss-webui:test")
	t.Setenv("MOSS_WEB_HOST", "127.0.0.1")
	t.Setenv("MOSS_WEB_PORT", "0")
	t.Setenv("MOSS_CLOUD_MODEL_PORT", "0")
	t.Setenv("MOSS_WORKER_CONTROL_CA", "")
	t.Setenv("MOSS_DOCKER_SOCKET", filepath.Join(root, "engine.sock"))
	t.Setenv("PATH", root)
	// An empty installation has no networks or containers to recover.
	engineListener, err := net.Listen("unix", filepath.Join(root, "engine.sock"))
	if err != nil {
		t.Fatal(err)
	}
	engine := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1.48/containers/json" {
			t.Errorf("unexpected startup call %s", r.URL.Path)
		}
		_, _ = io.WriteString(w, "[]")
	})}
	go engine.Serve(engineListener)
	defer engine.Close()
	ctx, cancel := context.WithCancel(context.Background())
	w := &worker{}
	tlsWorker := httptest.NewUnstartedServer(w)
	controller := httptest.NewTLSServer(http.NotFoundHandler())
	defer controller.Close()
	w.peer = controller.Certificate().Raw
	tlsWorker.TLS = &tls.Config{ClientAuth: tls.RequestClientCert, MinVersion: tls.VersionTLS13}
	tlsWorker.StartTLS()
	defer tlsWorker.Close()
	tr := tlsWorker.Client().Transport.(*http.Transport).Clone()
	tr.TLSClientConfig.Certificates = controller.TLS.Certificates
	defer tr.CloseIdleConnections()
	client := http.Client{Transport: tr, Timeout: time.Second}
	done := make(chan error, 1)
	go func() { done <- runRuntime(ctx, binding{Origin: controller.URL, Control: controller.URL}, w) }()
	defer func() {
		cancel()
		select {
		case err := <-done:
			if err != nil {
				t.Error(err)
			}
		case <-time.After(5 * time.Second):
			t.Error("worker did not stop")
		}
	}()
	deadline := time.Now().Add(5 * time.Second)
	for {
		res, err := client.Get(tlsWorker.URL + "/healthz")
		if err != nil {
			t.Fatal(err)
		}
		var body record
		_ = json.NewDecoder(res.Body).Decode(&body)
		res.Body.Close()
		if res.StatusCode == 200 {
			if body.str("mode") != "worker" || body.num("releaseProtocol") != 1 {
				t.Fatal(body)
			}
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("runtime did not start")
		}
		time.Sleep(10 * time.Millisecond)
	}
	if _, err := os.Stat(filepath.Join(root, "worker.sqlite")); err != nil {
		t.Fatal(err)
	}
}
