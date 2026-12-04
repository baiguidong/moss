package main

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type trafficGroup struct {
	ctx    context.Context
	cancel context.CancelFunc
}

func (u *workerRuntime) trafficFor(id string) context.Context {
	u.mu.Lock()
	defer u.mu.Unlock()
	g := u.traffic[id]
	if g == nil {
		ctx, cancel := context.WithCancel(u.ctx)
		g = &trafficGroup{ctx, cancel}
		u.traffic[id] = g
	}
	return g.ctx
}
func (u *workerRuntime) fenceTraffic(id string) {
	u.mu.Lock()
	defer u.mu.Unlock()
	if g := u.traffic[id]; g != nil {
		g.cancel()
		delete(u.traffic, id)
	}
	for k, v := range u.routes {
		if v.env == id {
			v.cancel()
			delete(u.routes, k)
		}
	}
}
func (u *workerRuntime) recover(ctx context.Context) error {
	c := u.computers
	rows, err := c.store.records("SELECT data FROM environments ORDER BY id")
	if err != nil {
		return err
	}
	for _, row := range rows {
		if id := row.str("containerId"); id != "" {
			if err = c.attach(ctx, row); err != nil {
				if _, storeErr := c.store.patch(row.str("id"), record{"state": "error", "error": err.Error()}); storeErr != nil {
					return storeErr
				}
				continue
			}
			if j := row.obj("upgrade"); j != nil {
				if err = c.recoverUpgrade(ctx, row); err != nil {
					return err
				}
			}
		}
		if id := row.str("operation"); id != "" {
			op, err := oneRecord(c.store.db, "SELECT data FROM operations WHERE id=? AND environment=?", id, row.str("id"))
			if err != nil {
				return err
			}
			u.snapshots.run(op, true)
		}
	}
	if err := u.snapshots.reapHelpers(ctx); err != nil {
		log.Printf("snapshot helper cleanup: %v", err)
	}
	return u.snapshots.collect(ctx)
}
func (u *workerRuntime) private(w http.ResponseWriter, r *http.Request) {
	// This port is shared with untrusted personal Docker networks. Only the
	// environment-authenticated callback API is reachable from those networks.
	if strings.HasPrefix(r.URL.Path, "/_moss-auth/") {
		if err := u.hostCallback(w, r); err != nil {
			status := 503
			var failure *httpFailure
			if errors.As(err, &failure) {
				status = failure.status
			}
			writeJSONError(w, status, err.Error())
		}
		return
	}
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	if net.ParseIP(host).IsLoopback() && r.URL.Path == "/healthz" {
		u.ServeHTTP(w, r)
		return
	}
	writeJSONError(w, 403, "Worker transport required")
}
func (u *workerRuntime) admin(w http.ResponseWriter, r *http.Request) {
	switch {
	case r.Method == "GET" && r.URL.Path == "/environments", r.Method == "POST" && (r.URL.Path == "/stop" || r.URL.Path == "/upgrade"):
		r.URL.Path = "/v1" + r.URL.Path
		u.ServeHTTP(w, r)
	case r.Method == "POST" && r.URL.Path == "/reconcile":
		if err := u.releases.reconcile(r.Context()); err != nil {
			writeJSONError(w, 409, err.Error())
			return
		}
		_ = jsonReply(w, 200, record{"ok": true})
	default:
		writeJSONError(w, 404, "Unknown command")
	}
}
func runRuntime(ctx context.Context, b binding, worker *worker) error {
	image := os.Getenv("MOSS_WEB_IMAGE")
	if image == "" {
		return errors.New("MOSS_WEB_IMAGE is required")
	}
	capacity, err := envInt("MOSS_CLOUD_MAX_USERS", 20, 1, 10000)
	if err != nil {
		return err
	}
	store, err := openRuntimeStore(stateRoot(), capacity)
	if err != nil {
		return err
	}
	defer store.close()
	computers, err := newComputers(store, b)
	if err != nil {
		return err
	}
	releases, err := newReleases(computers, image)
	if err != nil {
		return err
	}
	transport, err := modelTransport(b)
	if err != nil {
		return err
	}
	defer transport.CloseIdleConnections()
	control := &http.Client{Transport: transport, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	u := &workerRuntime{
		ctx:       ctx,
		computers: computers,
		releases:  releases,
		control:   control,
		sessions:  map[string]*cloudSession{},
		routes:    map[string]*publicRoute{},
		traffic:   map[string]*trafficGroup{},
	}
	u.snapshots, err = newSnapshots(u)
	if err != nil {
		return err
	}
	done := make(chan error, 3)
	models, modelURL, err := serveModels(b, done)
	if err != nil {
		return err
	}
	defer models.Close()
	u.modelURL = modelURL
	server := &http.Server{Handler: http.HandlerFunc(u.private), ReadHeaderTimeout: 10 * time.Second, BaseContext: func(net.Listener) context.Context { return ctx }}
	listener, err := net.Listen("tcp", net.JoinHostPort(os.Getenv("MOSS_WEB_HOST"), envString("MOSS_WEB_PORT", "43128")))
	if err != nil {
		return err
	}
	go func() { done <- server.Serve(listener) }()
	defer server.Close()
	if err = u.recover(ctx); err != nil {
		return err
	}
	socket := filepath.Join(stateRoot(), "admin.sock")
	if err = os.Remove(socket); err != nil && !os.IsNotExist(err) {
		return err
	}
	unix, err := net.Listen("unix", socket)
	if err != nil {
		return err
	}
	if err = os.Chmod(socket, 0600); err != nil {
		unix.Close()
		return err
	}
	admin := &http.Server{Handler: http.HandlerFunc(u.admin), ReadHeaderTimeout: 10 * time.Second, BaseContext: func(net.Listener) context.Context { return ctx }}
	go func() { done <- admin.Serve(unix) }()
	defer admin.Close()
	worker.mu.Lock()
	worker.runtime = u
	worker.mu.Unlock()
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		for {
			if err := releases.reconcile(ctx); err != nil && ctx.Err() == nil {
				log.Printf("release check: %v", err)
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(time.Minute):
			}
		}
	}()
	defer func() {
		worker.mu.Lock()
		worker.runtime = nil
		worker.mu.Unlock()
		cancel()
		server.Shutdown(context.Background())
		admin.Shutdown(context.Background())
		worker.requests.Wait()
		wg.Wait()
		u.snapshots.jobs.Wait()
	}()
	cleanup := time.NewTicker(10 * time.Second)
	defer cleanup.Stop()
	retired := time.NewTicker(time.Hour)
	defer retired.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case err := <-done:
			return err
		case <-cleanup.C:
			u.cleanup()
		case <-retired.C:
			if err := u.snapshots.collect(ctx); err != nil && !errors.Is(err, sql.ErrNoRows) {
				log.Printf("snapshot cleanup: %v", err)
			}
		}
	}
}
