package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"moss/server/credentials"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"
)

// Set from the root package.json when building a release.
var version = "dev"

func writeJSON(w http.ResponseWriter, status int, data any) {
	raw, err := json.Marshal(data)
	if err != nil {
		panic(err)
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Content-Length", strconv.Itoa(len(raw)))
	w.WriteHeader(status)
	_, _ = w.Write(raw)
}

func noStore(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Pragma", "no-cache")
}
func sendError(w http.ResponseWriter, err error) {
	var api *apiError
	if errors.As(err, &api) {
		if api.noStore {
			noStore(w)
		}
		writeJSON(w, api.status, map[string]string{"error": api.message})
		return
	}
	log.Print(err)
	writeJSON(w, 500, map[string]string{"error": "Internal server error"})
}
func stringField(fields map[string]json.RawMessage, key string) string {
	var value string
	_ = json.Unmarshal(fields[key], &value)
	return value
}
func readObject(w http.ResponseWriter, r *http.Request) (map[string]json.RawMessage, error) {
	var fields map[string]json.RawMessage
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(string(raw)) == "" {
		return fields, nil
	}
	if !json.Valid(raw) {
		return nil, &apiError{400, "Invalid JSON body", false}
	}
	if json.Unmarshal(raw, &fields) != nil || fields == nil {
		return nil, &apiError{400, "JSON body must be an object", false}
	}
	return fields, nil
}
func bearer(r *http.Request) string {
	scheme, token, ok := strings.Cut(r.Header.Get("Authorization"), " ")
	if !ok || !strings.EqualFold(scheme, "Bearer") {
		return ""
	}
	return strings.TrimSpace(token)
}
func readLimitedObject(w http.ResponseWriter, r *http.Request, limit int64) (map[string]json.RawMessage, error) {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	fields, err := readObject(w, r)
	var large *http.MaxBytesError
	if errors.As(err, &large) {
		return nil, &apiError{413, "Request body too large", false}
	}
	return fields, err
}
func introspect(w http.ResponseWriter, r *http.Request, db *sql.DB) {
	fields, err := readObject(w, r)
	if err != nil {
		sendError(w, err)
		return
	}
	var token string
	_ = json.Unmarshal(fields["token"], &token)
	token = strings.TrimSpace(token)
	if token == "" {
		writeJSON(w, 400, map[string]string{"error": "Missing token"})
		return
	}
	claims, err := authenticate(r.Context(), db, token)
	if err != nil {
		log.Print(err)
		writeJSON(w, 500, map[string]string{"error": "Database error"})
		return
	}
	if claims == nil {
		writeJSON(w, 200, map[string]bool{"active": false})
		return
	}
	writeJSON(w, 200, map[string]any{"active": true, "sub": claims.Subject, "org_id": claims.Organization, "role": claims.Role, "scopes": claims.Scopes, "key_id": claims.KeyID})
}

func (s control) handler() (http.Handler, error) {
	db, c := s.db, s.c
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) { w.Header().Set("Location", "/admin"); w.WriteHeader(302) })
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, map[string]any{"ok": true, "ready": true, "auth_mode": "local", "oauth_enabled": true, "role": "control-plane", "version": version, "server_execution": false})
	})
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()
		ok := checkDatabase(ctx, db) == nil
		status := 200
		if !ok {
			status = 503
		}
		writeJSON(w, status, map[string]bool{"ok": ok, "ready": ok})
	})
	mux.HandleFunc("POST /api/v1/auth/introspect", func(w http.ResponseWriter, r *http.Request) { introspect(w, r, db) })
	mux.HandleFunc("POST /api/v1/auth/token", sessionHandler(db, c, false))
	mux.HandleFunc("POST /api/v1/auth/login", sessionHandler(db, c, false))
	mux.HandleFunc("POST /api/v1/auth/oauth/refresh", sessionHandler(db, c, true))
	mux.HandleFunc("POST /api/v1/server-app-bindings", bindingHandler(db, c))
	mux.HandleFunc("DELETE /api/v1/server-app-bindings", bindingHandler(db, c))
	mux.HandleFunc("/internal/server-apps/", appControl(db, c))
	mux.HandleFunc("/api/v1/server-apps/{instance}/mcp", proxyApp)
	admin := adminHandler(c)
	mux.HandleFunc("GET /admin", admin)
	mux.HandleFunc("GET /admin/", admin)
	s.register(mux)
	if err := registerOAuth(mux, db, c); err != nil {
		return nil, err
	}
	mux.HandleFunc("/", s.authorized("", func(w http.ResponseWriter, r *http.Request, a *accessClaims) error { return problem(404, "Not found") }))
	badTrace := s.authorized("", func(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
		return problem(400, "Invalid trace id")
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Upgrade") != "" && headerToken(r.Header.Get("Connection"), "upgrade") {
			w.Header().Set("Connection", "close")
			w.WriteHeader(http.StatusGone)
			_, _ = io.WriteString(w, "Server execution retired")
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/v1/sessions/") && strings.Contains(r.URL.Path, "/trace") && strings.Contains(strings.ToLower(r.URL.EscapedPath()), "%2f") {
			badTrace(w, r)
			return
		}
		mux.ServeHTTP(w, r)
	}), nil
}

func headerToken(header, token string) bool {
	for _, part := range strings.Split(header, ",") {
		if strings.EqualFold(strings.TrimSpace(part), token) {
			return true
		}
	}
	return false
}
func run(ctx context.Context, args []string) error {
	c, err := readConfig()
	if err != nil {
		return err
	}
	if len(args) == 2 && args[0] == "cloud-storage" {
		return storageCredentials(ctx, c, args[1], os.Stdin, os.Stdout)
	}
	db, err := openDatabase(c.Database)
	if err != nil {
		return err
	}
	defer db.Close()
	if err := checkDatabase(ctx, db); err != nil {
		return err
	}
	if len(args) != 0 {
		if len(args) == 2 && args[0] == "db" && args[1] == "check" {
			fmt.Printf("Database connection OK (%s)\n", c.Database.Driver)
			return nil
		}
		return fmt.Errorf("unknown moss-server command: %s", args[0])
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	release, err := acquireOwner(ctx, c.Storage.RootDir, cancel)
	if err != nil {
		return err
	}
	defer release()
	if err := initializeSchema(ctx, db, c.Database.Driver); err != nil {
		return err
	}
	if err := bootstrap(ctx, db, c); err != nil {
		return err
	}
	listener, err := net.Listen("tcp", net.JoinHostPort(c.Server.Host, strconv.Itoa(c.Server.Port)))
	if err != nil {
		return err
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	s := control{im: &openIM{}, db: db, c: c, mail: &mailNotices{}, transfers: &cloudTransfers{}, shareSessions: &shareSessions{}, newAPI: &newAPI{c: c.NewAPI, store: credentials.Store{Root: c.Storage.RootDir, Home: home}}}
	h, err := s.handler()
	if err != nil {
		listener.Close()
		return err
	}
	maintenance, cancelMaintenance := context.WithCancel(ctx)
	stoppedMaintenance := make(chan struct{})
	go func() { defer close(stoppedMaintenance); s.cloudMaintenance(maintenance) }()
	defer func() { cancelMaintenance(); <-stoppedMaintenance }()
	server := http.Server{BaseContext: func(net.Listener) context.Context { return ctx }, Handler: h, ReadHeaderTimeout: 10 * time.Second}
	done := make(chan error, 1)
	go func() { done <- server.Serve(listener) }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		stop, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return server.Shutdown(stop)
	}
}

func main() {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	if err := run(ctx, os.Args[1:]); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
