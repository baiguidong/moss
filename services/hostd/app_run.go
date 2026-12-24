package main

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

type appLaunch struct {
	Restart         *appRestartSettings `json:"restart,omitempty"`
	AppID           string              `json:"appId"`
	ID              string              `json:"id"`
	Version         string              `json:"version"`
	Instance        string              `json:"instanceId"`
	OwnerPID        uint32              `json:"ownerPid"`
	Generation      int                 `json:"generation"`
	Token           string              `json:"launchToken"`
	Package         string              `json:"packageRoot"`
	Node            string              `json:"node"`
	Data            string              `json:"dataDir"`
	PathDirectories []string            `json:"pathDirectories,omitempty"`
}

var errAppLayout = errors.New("unsupported App runtime layout")

func inDirectory(root, name string) bool {
	relative, err := filepath.Rel(root, name)
	return err == nil && relative != "." && filepath.IsLocal(relative)
}

func (s *service) appCommand(q appLaunch, endpoint string) (*exec.Cmd, error) {
	if !leaseIDPattern.MatchString(q.ID) || !leaseIDPattern.MatchString(q.Token) || !appIDPattern.MatchString(q.AppID) || fullVersion(q.Version) == "" || !filepath.IsLocal(q.Version) || filepath.Base(q.Version) != q.Version {
		return nil, errors.New("invalid App launch identity")
	}
	app := filepath.Join(s.home, "apps", q.AppID, "versions", q.Version)
	if !sameInstallation(q.Package, app) {
		return nil, errAppLayout
	}
	data, err := filepath.EvalSymlinks(q.Data)
	dataRoot, rootErr := filepath.EvalSymlinks(filepath.Join(s.home, "apps-data"))
	if err != nil || rootErr != nil || !inDirectory(dataRoot, data) {
		return nil, errAppLayout
	}
	leaseDir := leasePath(s.home, q.AppID)
	var record appLeaseRecord
	raw, err := os.ReadFile(filepath.Join(leaseDir, q.ID+".json"))
	if err != nil || json.Unmarshal(raw, &record) != nil || record.ID != q.ID || record.AppID != q.AppID || record.Instance != q.Instance || record.Owner.PID != q.OwnerPID || record.Marker != "--moss-app-process="+q.ID {
		return nil, errors.New("App lease does not match launch")
	}
	owner := inspectProcess(processQuery{PID: q.OwnerPID})
	if owner.State != "alive" || owner.Started != record.Owner.Started {
		return nil, errors.New("App lease owner changed")
	}
	if _, err = os.Lstat(filepath.Join(leaseDir, q.ID+".child.json")); !errors.Is(err, os.ErrNotExist) {
		return nil, errors.New("lease already has a child")
	}
	var manifest struct {
		ID      string `json:"id"`
		Version string `json:"version"`
		Backend struct {
			Entry string `json:"entry"`
		} `json:"backend"`
	}
	raw, err = os.ReadFile(filepath.Join(app, "app.moss.json"))
	if err != nil || json.Unmarshal(raw, &manifest) != nil || manifest.ID != q.AppID || manifest.Version != q.Version || !filepath.IsLocal(manifest.Backend.Entry) {
		return nil, errors.New("invalid installed App manifest")
	}
	entry, err := filepath.EvalSymlinks(filepath.Join(app, manifest.Backend.Entry))
	appReal, rootErr := filepath.EvalSymlinks(app)
	if err != nil || rootErr != nil || !inDirectory(appReal, entry) {
		return nil, errors.New("invalid installed App entry")
	}
	exe, err := os.Executable()
	if err != nil {
		return nil, err
	}
	resources := filepath.Dir(filepath.Dir(exe))
	bootstrap := filepath.Join(resources, "packages", "app-runtime", "src", "process", "bootstrap.mjs")
	if _, err = os.Stat(bootstrap); err != nil {
		return nil, errAppLayout
	}
	runtimeHome := os.Getenv("MOSS_RUNTIME_HOME")
	if runtimeHome == "" {
		runtimeHome = filepath.Join(s.home, "runtimes")
	}
	versions := filepath.Join(runtimeHome, "node", "versions")
	relative, err := filepath.Rel(versions, q.Node)
	if err != nil || !filepath.IsLocal(relative) {
		return nil, errAppLayout
	}
	parts := strings.Split(filepath.ToSlash(relative), "/")
	if len(parts) < 2 || fullVersion(parts[0]) == "" {
		return nil, errAppLayout
	}
	suffix := "bin/node"
	if runtime.GOOS == "windows" {
		suffix = "node.exe"
	}
	if strings.Join(parts[1:], "/") != suffix {
		return nil, errAppLayout
	}
	script := filepath.ToSlash(bootstrap)
	if runtime.GOOS == "windows" {
		script = "/" + script
	}
	u := url.URL{Scheme: "file", Path: script}
	cmd := exec.Command(q.Node, "--import", u.String(), entry, record.Marker)
	cmd.Dir = app
	for _, key := range []string{"PATH", "HOME", "USERPROFILE", "TMPDIR", "TMP", "TEMP", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY"} {
		if value, ok := os.LookupEnv(key); ok {
			cmd.Env = append(cmd.Env, key+"="+value)
		}
	}
	if len(q.PathDirectories) != 0 {
		appsRoot, err := filepath.EvalSymlinks(filepath.Join(s.home, "apps"))
		if err != nil {
			return nil, errAppLayout
		}
		entries := filepath.SplitList(os.Getenv("PATH"))
		for _, directory := range q.PathDirectories {
			if !filepath.IsAbs(directory) || strings.ContainsRune(directory, filepath.ListSeparator) {
				return nil, errors.New("invalid App PATH directory")
			}
			relative, err := filepath.Rel(appsRoot, directory)
			parts := strings.Split(relative, string(filepath.Separator))
			if err != nil || !filepath.IsLocal(relative) || len(parts) < 4 || !appIDPattern.MatchString(parts[0]) ||
				parts[1] != "versions" || fullVersion(parts[2]) == "" {
				return nil, errors.New("invalid App PATH directory")
			}
			resolved, err := filepath.EvalSymlinks(directory)
			if err == nil && resolved == directory {
				entries = append(entries, directory)
			}
		}
		cmd.Env = append(cmd.Env, "PATH="+strings.Join(entries, string(filepath.ListSeparator)))
	}
	cmd.Env = append(cmd.Env, "NODE_ENV=production", "MOSS_APP_ID="+q.AppID, "MOSS_APP_VERSION="+q.Version, "MOSS_APP_INSTANCE_ID="+q.Instance, "MOSS_APP_DATA_DIR="+q.Data, fmt.Sprint("MOSS_APP_GENERATION=", q.Generation), "MOSS_APP_LAUNCH_TOKEN="+q.Token, "MOSS_HOSTD_APP_CHANNEL="+endpoint)
	prepareAppTree(cmd)
	cmd.WaitDelay = 500 * time.Millisecond
	return cmd, nil
}

type appEventWriter struct {
	mu  sync.Mutex
	w   http.ResponseWriter
	ctl *http.ResponseController
}

func (out *appEventWriter) send(event any) error {
	out.mu.Lock()
	defer out.mu.Unlock()
	out.ctl.SetWriteDeadline(time.Now().Add(10 * time.Second))
	if err := json.NewEncoder(out.w).Encode(event); err != nil {
		return err
	}
	err := out.ctl.Flush()
	out.ctl.SetWriteDeadline(time.Time{})
	return err
}

type appOutput struct {
	stream string
	out    *appEventWriter
}

func (o appOutput) Write(p []byte) (int, error) {
	err := o.out.send(map[string]any{"stream": o.stream, "data": p})
	return len(p), err
}

func (s *service) runApp(w http.ResponseWriter, r *http.Request) {
	ctl := http.NewResponseController(w)
	if err := ctl.EnableFullDuplex(); err != nil {
		respond(w, 500, map[string]string{"code": "duplex_unavailable"})
		return
	}
	input := bufio.NewReaderSize(r.Body, 32<<10)
	ctl.SetReadDeadline(time.Now().Add(5 * time.Second))
	first, err := input.ReadSlice('\n')
	var q appLaunch
	if err != nil || json.Unmarshal(first, &q) != nil {
		respond(w, 400, map[string]string{"code": "invalid_launch"})
		return
	}
	ctl.SetReadDeadline(time.Time{})
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	// One active launcher per lease, including while the child has no record yet.
	if _, ok := s.runningApps.LoadOrStore(q.ID, true); ok {
		respond(w, 409, map[string]string{"code": "app_already_running"})
		return
	}
	defer s.runningApps.Delete(q.ID)
	dir, err := os.MkdirTemp("", "moss-app-")
	if err != nil {
		respond(w, 500, map[string]string{"code": "app_channel_failed"})
		return
	}
	defer os.RemoveAll(dir)
	var nonce [16]byte
	if _, err = rand.Read(nonce[:]); err != nil {
		respond(w, 500, map[string]string{"code": "app_channel_failed"})
		return
	}
	listener, endpoint, err := localListener(dir, hex.EncodeToString(nonce[:]))
	if err != nil {
		respond(w, 500, map[string]string{"code": "app_channel_failed"})
		return
	}
	defer listener.Close()
	cmd, err := s.appCommand(q, endpoint)
	if errors.Is(err, errAppLayout) {
		respond(w, 409, map[string]string{"code": "unsupported_app_layout"})
		return
	}
	if err != nil {
		respond(w, 409, map[string]string{"code": "invalid_launch", "message": err.Error()})
		return
	}
	// Keep output queued until the PID is delivered, even on an early Node error.
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		respond(w, 500, map[string]string{"code": "app_output_failed"})
		return
	}
	stderr, err := cmd.StderrPipe()
	if err != nil {
		respond(w, 500, map[string]string{"code": "app_output_failed"})
		return
	}
	if err = cmd.Start(); err != nil {
		respond(w, 500, map[string]string{"code": "app_start_failed", "message": err.Error()})
		return
	}
	reap, err := claimAppTree(cmd)
	if err != nil {
		cmd.Process.Kill()
		cmd.Wait()
		respond(w, 500, map[string]string{"code": "app_tree_failed", "message": err.Error()})
		return
	}
	stop := sync.OnceValue(reap)
	defer stop()
	out := &appEventWriter{w: w, ctl: ctl}
	w.Header().Set("Content-Type", "application/x-ndjson")
	w.Header().Set("Cache-Control", "no-store")
	if err = out.send(map[string]int{"pid": cmd.Process.Pid}); err != nil {
		stop()
		cmd.Wait()
		return
	}
	var outputs sync.WaitGroup
	for stream, reader := range map[string]io.ReadCloser{"stdout": stdout, "stderr": stderr} {
		outputs.Add(1)
		go func() { defer outputs.Done(); io.Copy(appOutput{stream, out}, reader) }()
	}
	done := make(chan struct{})
	go func() { cmd.Wait(); close(done) }()
	defer func() { stop(); <-done; outputs.Wait() }()
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	accepted := make(chan net.Conn)
	go func() {
		conn, err := listener.Accept()
		if err != nil {
			return
		}
		select {
		case accepted <- conn:
		case <-ctx.Done():
			conn.Close()
		}
	}()
	var conn net.Conn
	select {
	case conn = <-accepted:
	case <-done:
	case <-ctx.Done():
		return
	case <-s.closed:
		return
	case <-time.After(15 * time.Second):
		stop()
	}
	if conn != nil {
		listener.Close()
		readDone := make(chan struct{})
		hostDone := make(chan struct{})
		heartbeatCtx, endHeartbeat := context.WithCancel(ctx)
		defer endHeartbeat()
		watchdog := &appWatchdog{}
		go func() {
			defer close(readDone)
			scan := bufio.NewScanner(conn)
			scan.Buffer(make([]byte, 32768), 2<<20)
			for scan.Scan() {
				line := scan.Bytes()
				var envelope struct {
					Type    string
					Payload struct {
						LaunchToken string
						Generation  int
					}
				}
				if json.Unmarshal(line, &envelope) == nil && envelope.Type == "service.pong" && envelope.Payload.LaunchToken == q.Token && envelope.Payload.Generation == q.Generation {
					watchdog.refresh()
				}
				if !json.Valid(line) || out.send(map[string]any{"message": json.RawMessage(line)}) != nil {
					break
				}
			}
			cancel()
		}()
		go func() {
			defer close(hostDone)
			scan := bufio.NewScanner(input)
			scan.Buffer(make([]byte, 32768), 2<<20)
			for scan.Scan() {
				var msg struct {
					Message   json.RawMessage `json:"message"`
					Heartbeat *appHeartbeat   `json:"heartbeat"`
				}
				if json.Unmarshal(scan.Bytes(), &msg) != nil {
					break
				}
				if msg.Heartbeat != nil {
					watchdog.start(heartbeatCtx, *msg.Heartbeat, q, conn, func() { out.send(map[string]string{"failure": "App Backend health check timed out"}); cancel() })
					continue
				}
				if len(msg.Message) == 0 {
					break
				}
				var envelope struct{ Type string }
				if json.Unmarshal(msg.Message, &envelope) == nil && envelope.Type == "service.shutdown" {
					endHeartbeat()
				}
				if _, err := conn.Write(append(msg.Message, '\n')); err != nil {
					break
				}
			}
			cancel()
		}()
		select {
		case <-done:
		case <-ctx.Done():
		case <-s.closed:
		}
		conn.Close()
		ctl.SetReadDeadline(time.Now())
		<-hostDone
		<-readDone
	}
	stop()
	<-done
	outputs.Wait()
	out.send(map[string]any{"exitCode": cmd.ProcessState.ExitCode(), "treeReaped": stop(), "restart": q.Restart.afterExit(time.Now().UnixMilli())})
}
