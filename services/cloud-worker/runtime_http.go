package main

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httputil"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

type cloudSession struct {
	mu                      sync.Mutex
	id, env, access, cookie string
	account                 record
	checked, expires        time.Time
	generation              int64
	ctx                     context.Context
	cancel                  context.CancelFunc
}
type publicRoute struct {
	env, kind, key string
	expires        time.Time
	ctx            context.Context
	cancel         context.CancelFunc
}
type workerRuntime struct {
	traffic   map[string]*trafficGroup
	computers *computers
	releases  *releases
	snapshots *snapshotService
	control   *http.Client
	modelURL  string
	ctx       context.Context
	mu        sync.Mutex
	sessions  map[string]*cloudSession
	routes    map[string]*publicRoute
}

func jsonReply(w http.ResponseWriter, status int, value any) error {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	return json.NewEncoder(w).Encode(value)
}
func inputJSON(w http.ResponseWriter, r *http.Request, dest any) error {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10))
	if err := decoder.Decode(dest); err != nil {
		return &httpFailure{400, "请求格式无效"}
	}
	if decoder.Decode(new(any)) != io.EOF {
		return &httpFailure{400, "请求格式无效"}
	}
	return nil
}
func (u *workerRuntime) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	if err := u.handle(w, r); err != nil {
		status := 503
		var failure *httpFailure
		if errors.As(err, &failure) {
			status = failure.status
		} else if errors.Is(err, sql.ErrNoRows) {
			status = 404
		}
		writeJSONError(w, status, err.Error())
	}
}
func (u *workerRuntime) ask(ctx context.Context, method, path, access string, input any, result any) error {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return fetchJSON(ctx, u.control, method, u.computers.binding.Control+path, http.Header{"Authorization": {"Bearer " + access}}, input, result)
}
func (u *workerRuntime) identity(ctx context.Context, access string) (record, error) {
	var id record
	err := u.ask(ctx, "GET", "/api/v1/auth/me", access, nil, &id)
	if err == nil && id.obj("user").str("id") == "" {
		err = &httpFailure{401, "无效账号"}
	}
	return id, err
}
func (u *workerRuntime) allowed(ctx context.Context, access, id string) error {
	var result struct {
		Hosts []struct {
			ID     string
			Access struct {
				Allowed *bool
				Reason  string
			}
		}
	}
	if err := u.ask(ctx, "GET", "/api/v1/hosts", access, nil, &result); err != nil {
		return err
	}
	for _, host := range result.Hosts {
		if host.ID == id && host.Access.Allowed != nil && !*host.Access.Allowed {
			return &httpFailure{403, host.Access.Reason}
		}
	}
	return nil
}
func publicAccount(id record) record {
	user := id.obj("user")
	name := ""
	for _, k := range []string{"name", "username", "email", "id"} {
		if val := strings.TrimSpace(user.str(k)); val != "" {
			name = val
			break
		}
	}
	return record{"userName": name, "userEmail": strings.TrimSpace(user.str("email"))}
}
func (u *workerRuntime) grant(ctx context.Context, s *cloudSession, row record) error {
	if err := u.allowed(ctx, s.access, s.env); err != nil {
		return err
	}
	if gen := row.num("generation"); gen > 0 {
		if _, err := u.computers.control(ctx, row, "generation", record{"generation": gen}); err != nil {
			return err
		}
	}
	result, err := u.computers.control(ctx, row, "login", record{"accessToken": s.access})
	if err != nil {
		return err
	}
	if result.str("cookie") == "" {
		return errors.New("Host 未返回会话")
	}
	s.cookie = result.str("cookie")
	s.generation = row.num("generation")
	return nil
}
func (u *workerRuntime) login(w http.ResponseWriter, r *http.Request) error {
	access, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok || strings.TrimSpace(access) == "" {
		return &httpFailure{401, "需要企业账号授权"}
	}
	if r.Header.Get("Origin") != u.computers.binding.Origin {
		return &httpFailure{403, "请求来源无效"}
	}
	var input struct{ Management bool }
	if err := inputJSON(w, r, &input); err != nil {
		return err
	}
	id, err := u.identity(r.Context(), access)
	if err != nil {
		return err
	}
	org, user := id.obj("organization").str("id"), id.obj("user").str("id")
	if err = u.allowed(r.Context(), access, environmentID(org, user)); err != nil {
		return err
	}
	row, err := u.computers.store.ensure(org, user)
	if err != nil {
		return err
	}
	env := row.str("id")
	leave, err := u.releases.enter(env)
	if err != nil {
		return err
	}
	defer leave()
	if !input.Management || row.str("containerId") == "" {
		image := u.releases.image()
		if row.str("containerId") == "" {
			target := u.releases.current()
			if target.Image != "" {
				_, err = u.releases.resolve(r.Context(), target, false)
				image = target.Image
			}
		}
		if err == nil {
			_, err = u.computers.ensure(r.Context(), env, image)
		}
		if err != nil {
			if _, err = u.computers.store.patch(env, record{"state": "error", "error": err.Error()}); err != nil {
				return err
			}
		}
		row, err = u.computers.store.get(env)
		if err != nil {
			return err
		}
	}
	ctx, cancel := context.WithCancel(u.ctx)
	s := &cloudSession{id: token(), env: env, access: access, account: publicAccount(id), checked: time.Now(), expires: time.Now().Add(time.Hour), ctx: ctx, cancel: cancel}
	if !input.Management && row.str("operation") == "" && row.str("state") == "ready" {
		_ = u.grant(r.Context(), s, row)
	}
	u.mu.Lock()
	if len(u.sessions) >= 1000 {
		var oldest *cloudSession
		for _, other := range u.sessions {
			if oldest == nil || other.expires.Before(oldest.expires) {
				oldest = other
			}
		}
		oldest.cancel()
		delete(u.sessions, oldest.id)
	}
	u.sessions[s.id] = s
	u.mu.Unlock()
	http.SetCookie(w, &http.Cookie{
		Name:     "moss_cloud",
		Value:    s.id,
		Path:     "/",
		HttpOnly: true,
		Secure:   strings.HasPrefix(u.computers.binding.Origin, "https:"),
		SameSite: http.SameSiteStrictMode,
	})
	return jsonReply(w, 200, record{"ok": true, "reload": true})
}
func (u *workerRuntime) authenticate(r *http.Request) (*cloudSession, record, error) {
	cookie, err := r.Cookie("moss_cloud")
	if err != nil {
		return nil, nil, nil
	}
	u.mu.Lock()
	s := u.sessions[cookie.Value]
	u.mu.Unlock()
	if s == nil || s.ctx.Err() != nil || time.Now().After(s.expires) {
		return nil, nil, nil
	}
	row, err := u.computers.store.get(s.env)
	if err != nil {
		return nil, nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if time.Since(s.checked) > 30*time.Second {
		id, err := u.identity(r.Context(), s.access)
		if err == nil && (id.obj("user").str("id") != row.str("userId") || id.obj("organization").str("id") != row.str("orgId")) {
			err = &httpFailure{403, "账号已变更"}
		}
		if err == nil {
			err = u.allowed(r.Context(), s.access, s.env)
		}
		if err != nil {
			var e *httpFailure
			if errors.As(err, &e) && (e.status == 401 || e.status == 403) {
				s.cancel()
				return nil, nil, nil
			}
			return nil, nil, err
		}
		s.account = publicAccount(id)
		s.checked = time.Now()
	}
	return s, row, nil
}
func (u *workerRuntime) fence(id string) {
	u.mu.Lock()
	defer u.mu.Unlock()
	for k, s := range u.sessions {
		if s.env == id {
			s.cancel()
			delete(u.sessions, k)
		}
	}
	for k, v := range u.routes {
		if v.env == id {
			v.cancel()
			delete(u.routes, k)
		}
	}
}
func (u *workerRuntime) handle(w http.ResponseWriter, r *http.Request) error {
	p := r.URL.Path
	if !strings.HasPrefix(r.RequestURI, "/") || strings.HasPrefix(p, "//") {
		return &httpFailure{400, "Invalid request URL"}
	}
	if domain := strings.ToLower(u.computers.binding.Preview); domain != "" && strings.HasSuffix(strings.ToLower(strings.Split(r.Host, ":")[0]), "."+domain) {
		_, err := u.publicProxy(w, r)
		return err
	}
	if strings.HasPrefix(p, "/_moss-auth/") {
		return u.hostCallback(w, r)
	}
	if strings.HasPrefix(p, "/v1/") {
		return u.management(w, r)
	}
	if p == "/healthz" {
		return jsonReply(w, 200, record{"ok": true, "mode": "worker", "protocol": 1, "releaseProtocol": 1, "capacity": u.computers.store.capacity})
	}
	if p == "/api/desktop/login" && r.Method == "POST" {
		return u.login(w, r)
	}
	if ok, err := u.publicProxy(w, r); ok {
		return err
	}
	if strings.HasPrefix(p, "/internal/") || strings.HasPrefix(p, "/_cloud/") {
		return &httpFailure{403, "Forbidden"}
	}
	ws := strings.EqualFold(r.Header.Get("Upgrade"), "websocket")
	if (ws || r.Method != "GET" && r.Method != "HEAD") && r.Header.Get("Origin") != u.computers.binding.Origin {
		return &httpFailure{403, "请求来源无效"}
	}
	s, row, err := u.authenticate(r)
	if err != nil {
		return err
	}
	if s == nil {
		if p == "/api/auth" {
			return jsonReply(w, 200, record{"authenticated": false, "managed": true, "mode": "server", "hostUnavailable": false, "account": nil, "environment": nil})
		}
		return &httpFailure{401, "请先登录"}
	}
	leave, err := u.releases.enter(s.env)
	if err != nil {
		return err
	}
	defer leave()
	switch p {
	case "/api/auth":
		s.mu.Lock()
		defer s.mu.Unlock()
		unavailable := false
		if r.URL.Query().Get("management") != "1" && row.str("operation") == "" && row.str("desiredState") == "running" {
			// Host sessions can expire independently or be lost on a Host restart.
			target, e := u.computers.target(r.Context(), row)
			var auth struct{ Authenticated bool }
			if e == nil && s.cookie != "" {
				ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
				e = fetchJSON(ctx, u.computers.client, "GET", target.String()+"/api/auth", http.Header{"Cookie": {s.cookie}}, nil, &auth)
				cancel()
			}
			if e != nil || !auth.Authenticated || s.generation != row.num("generation") {
				unavailable = u.grant(r.Context(), s, row) != nil
			}
		}
		return jsonReply(w, 200, record{"authenticated": true, "mode": "server", "managed": true, "account": s.account, "environment": row.public(), "hostUnavailable": unavailable})
	case "/api/logout":
		if r.Method == "POST" {
			s.mu.Lock()
			cookie := s.cookie
			s.mu.Unlock()
			if t, e := u.computers.target(r.Context(), row); e == nil {
				ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
				_ = fetchJSON(ctx, u.computers.client, "POST", t.String()+"/api/logout", http.Header{"Cookie": {cookie}, "Origin": {u.computers.binding.Origin}}, nil, nil)
				cancel()
			}
			s.cancel()
			u.mu.Lock()
			delete(u.sessions, s.id)
			u.mu.Unlock()
			w.Header().Set("Clear-Site-Data", `"cache", "storage"`)
			return jsonReply(w, 200, record{"ok": true})
		}
	}
	if strings.HasPrefix(p, "/api/cloud/") {
		return u.snapshots.handle(w, r, s, row)
	}
	if p == "/" && (row.str("state") != "ready" || row.str("operation") != "") {
		http.Redirect(w, r, "/?window=cloud-environment", 303)
		return nil
	}
	if row.str("operation") != "" || row.str("desiredState") != "running" {
		return jsonReply(w, 503, record{"error": "云电脑正在维护", "code": "ENVIRONMENT_MAINTENANCE"})
	}
	gen := r.Header.Get("X-Moss-Generation")
	if ws {
		gen = r.URL.Query().Get("generation")
	}
	if gen == "" {
		gen = "0"
	}
	if (ws || r.Method != "GET" && r.Method != "HEAD") && gen != strconv.FormatInt(row.num("generation"), 10) {
		return jsonReply(w, 409, record{"error": "环境已恢复，请刷新页面", "code": "ENVIRONMENT_CHANGED"})
	}
	if ws && p != "/api/ws" {
		return &httpFailure{403, "Forbidden"}
	}
	s.mu.Lock()
	if s.cookie == "" || s.generation != row.num("generation") {
		err = u.grant(r.Context(), s, row)
	}
	cookie := s.cookie
	s.mu.Unlock()
	if err != nil {
		return err
	}
	target, err := u.computers.target(r.Context(), row)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	traffic := u.trafficFor(s.env)
	unwatch := context.AfterFunc(traffic, cancel)
	defer unwatch()
	current, err := u.computers.store.get(s.env)
	if err != nil {
		return err
	}
	if current.num("generation") != row.num("generation") || current.str("operation") != "" || current.str("containerId") != row.str("containerId") {
		return &httpFailure{409, "环境已变化，请刷新"}
	}
	stop := context.AfterFunc(s.ctx, cancel)
	defer stop()
	if ws {
		go u.watchAuthorization(ctx, cancel, r)
	}
	proxy := httputil.ReverseProxy{Transport: u.computers.client.Transport, FlushInterval: -1, Rewrite: func(req *httputil.ProxyRequest) {
		req.SetURL(target)
		if ws {
			// The Worker has validated the generation. The Host upgrades only /api/ws.
			req.Out.URL.RawQuery = ""
			req.Out.URL.ForceQuery = false
		}
		req.Out.Host = "moss-host"
		for k := range req.Out.Header {
			if strings.HasPrefix(strings.ToLower(k), "x-moss-") {
				req.Out.Header.Del(k)
			}
		}
		req.Out.Header.Del("Authorization")
		req.Out.Header.Del("Proxy-Authorization")
		req.Out.Header.Set("Cookie", cookie)
	}, ModifyResponse: func(res *http.Response) error {
		res.Header.Del("Set-Cookie")
		res.Header.Del("Clear-Site-Data")
		res.Header.Set("Cache-Control", "no-store")
		return nil
	}}
	proxy.ServeHTTP(w, r.WithContext(ctx))
	return nil
}
func (u *workerRuntime) watchAuthorization(ctx context.Context, cancel context.CancelFunc, r *http.Request) {
	t := time.NewTicker(30 * time.Second)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			s, _, err := u.authenticate(r.WithContext(ctx))
			if err != nil || s == nil {
				cancel()
				return
			}
		}
	}
}
func (u *workerRuntime) management(w http.ResponseWriter, r *http.Request) error {
	if r.Method == "GET" && r.URL.Path == "/v1/environments" {
		rows, err := u.computers.store.records("SELECT data FROM environments ORDER BY id")
		if err != nil {
			return err
		}
		for i, r := range rows {
			rows[i] = r.public()
		}
		return jsonReply(w, 200, rows)
	}
	if r.Method != "POST" {
		return &httpFailure{404, "Not found"}
	}
	var input record
	if err := inputJSON(w, r, &input); err != nil {
		return err
	}
	switch r.URL.Path {
	case "/v1/update-target":
		if err := u.releases.set(releaseTarget{input.str("image"), input.str("ref")}); err != nil {
			return err
		}
		return jsonReply(w, 200, record{"ok": true})
	case "/v1/route":
		u.mu.Lock()
		defer u.mu.Unlock()
		found := false
		for _, route := range u.routes {
			if route.kind == input.str("kind") && time.Now().Before(route.expires) && fmt.Sprintf("%x", sha256.Sum256([]byte(route.key))) == input.str("key") {
				found = true
				break
			}
		}
		return jsonReply(w, 200, record{"found": found})
	case "/v1/stop":
		row, err := u.computers.stop(r.Context(), input.str("id"))
		if err != nil {
			return err
		}
		u.fence(row.str("id"))
		return jsonReply(w, 200, row.public())
	case "/v1/upgrade":
		im, err := u.releases.resolve(r.Context(), releaseTarget{input.str("image"), input.str("image")}, false)
		if err != nil {
			return err
		}
		row, err := u.computers.upgrade(r.Context(), input.str("id"), im, nil)
		if err != nil {
			return err
		}
		return jsonReply(w, 200, row.public())
	}
	return &httpFailure{404, "Not found"}
}

var routeKeys = map[string]*regexp.Regexp{
	"port":     regexp.MustCompile("^[a-f0-9]{48}$"),
	"resource": regexp.MustCompile("^[A-Za-z0-9_-]{43}$"),
	"oauth":    regexp.MustCompile("^[A-Za-z0-9_-]{16,256}$"),
}

func (u *workerRuntime) register(w http.ResponseWriter, r *http.Request, id, kind string) error {
	var input record
	if err := inputJSON(w, r, &input); err != nil {
		return err
	}
	key := input.str("token")
	limit := 1000
	ttl := 25 * time.Hour
	if kind == "oauth" {
		key = input.str("state")
		ttl = 11 * time.Minute
	}
	if kind == "resource" {
		limit = 10000
	}
	if kind == "port" && u.computers.binding.Preview == "" {
		return &httpFailure{400, "Invalid port preview"}
	}
	expiry := time.UnixMilli(input.num("expiresAt"))
	now := time.Now()
	if !routeKeys[kind].MatchString(key) || !expiry.After(now) || expiry.Sub(now) > ttl {
		return &httpFailure{400, "Invalid route"}
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	n := 0
	for _, v := range u.routes {
		if v.kind == kind {
			n++
		}
	}
	if u.routes[kind+key] != nil || n >= limit {
		return &httpFailure{400, "Invalid route"}
	}
	ctx, cancel := context.WithDeadline(u.ctx, expiry)
	u.routes[kind+key] = &publicRoute{id, kind, key, expiry, ctx, cancel}
	return jsonReply(w, 200, record{"ok": true})
}
func (u *workerRuntime) cleanup() {
	u.mu.Lock()
	defer u.mu.Unlock()
	for k, s := range u.sessions {
		if time.Now().After(s.expires) || s.ctx.Err() != nil {
			s.cancel()
			delete(u.sessions, k)
		}
	}
	for k, v := range u.routes {
		if !time.Now().Before(v.expires) {
			v.cancel()
			delete(u.routes, k)
		}
	}
}
func (u *workerRuntime) publicProxy(w http.ResponseWriter, r *http.Request) (bool, error) {
	host := strings.ToLower(strings.Split(r.Host, ":")[0])
	kind, key := "", ""
	domain := strings.ToLower(u.computers.binding.Preview)
	switch {
	case domain != "" && strings.HasSuffix(host, "."+domain):
		kind = "port"
		key = strings.TrimSuffix(host, "."+domain)
	case r.URL.Path == "/api/oauth/callback":
		kind = "oauth"
		key = r.URL.Query().Get("state")
	case strings.HasPrefix(r.URL.Path, "/_moss/resource/"):
		kind = "resource"
		key, _, _ = strings.Cut(strings.TrimPrefix(r.URL.Path, "/_moss/resource/"), "/")
	default:
		return false, nil
	}
	if kind == "oauth" && (len(r.URL.Query()["state"]) != 1 || len(r.URL.RawQuery) > 8192 || r.Method != "GET") {
		return true, &httpFailure{400, "授权回调已失效"}
	}
	if kind == "resource" && (r.Method != "GET" && r.Method != "HEAD" && r.Method != "OPTIONS") {
		return true, &httpFailure{404, "Resource expired"}
	}
	if kind == "port" && (r.Method != "GET" && r.Method != "HEAD" || r.Header.Get("Upgrade") != "") && r.Header.Get("Origin") != "https://"+host {
		return true, &httpFailure{403, "Invalid preview origin"}
	}
	u.mu.Lock()
	route := u.routes[kind+key]
	if route != nil && kind == "oauth" {
		delete(u.routes, kind+key)
	}
	u.mu.Unlock()
	if route == nil || route.ctx.Err() != nil {
		status := 404
		if kind == "oauth" {
			status = 400
		}
		return true, &httpFailure{status, "云电脑链接已失效"}
	}
	if kind == "oauth" {
		defer route.cancel()
	}
	row, err := u.computers.store.get(route.env)
	if err != nil {
		return true, err
	}
	if row.str("operation") != "" || row.str("desiredState") != "running" {
		return true, &httpFailure{410, "云电脑已停止"}
	}
	leave, err := u.releases.enter(route.env)
	if err != nil {
		return true, err
	}
	defer leave()
	target, err := u.computers.target(r.Context(), row)
	if err != nil {
		return true, err
	}
	if kind == "port" {
		target.Path = "/_moss/port/" + key
	}
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	stop := context.AfterFunc(route.ctx, cancel)
	defer stop()
	proxy := httputil.ReverseProxy{Transport: u.computers.client.Transport, FlushInterval: -1, Rewrite: func(p *httputil.ProxyRequest) {
		p.SetURL(target)
		if kind == "port" {
			p.Out.Host = r.Host
			p.Out.Header.Del("Authorization")
			p.Out.Header.Del("Proxy-Authorization")
			p.Out.Header.Del("Cookie")
			for _, c := range r.Cookies() {
				if !strings.EqualFold(c.Name, "moss_web") && !strings.EqualFold(c.Name, "moss_cloud") {
					p.Out.AddCookie(c)
				}
			}
			for k := range p.Out.Header {
				if strings.HasPrefix(strings.ToLower(k), "x-moss-") {
					p.Out.Header.Del(k)
				}
			}
		} else {
			p.Out.Header = make(http.Header)
			if v := r.Header.Get("Range"); v != "" && kind == "resource" {
				p.Out.Header.Set("Range", v)
			}
		}
	}, ModifyResponse: func(res *http.Response) error {
		if kind == "oauth" {
			res.Header = http.Header{
				"Content-Type":            {"text/html; charset=utf-8"},
				"Cache-Control":           {"no-store"},
				"Content-Security-Policy": {"default-src 'none'; frame-ancestors 'none'"},
			}
		}
		return nil
	}}
	proxy.ServeHTTP(w, r.WithContext(ctx))
	return true, nil
}

var managedDownload = regexp.MustCompile("^/api/v1/managed-resources/(skill|expert)/[a-zA-Z0-9_-]+/download$")
var appMCP = regexp.MustCompile("^/api/v1/server-apps/[a-zA-Z0-9_-]+/mcp$")

func (u *workerRuntime) hostCallback(w http.ResponseWriter, r *http.Request) error {
	row, err := u.computers.store.get(r.Header.Get("X-Moss-Environment"))
	if err != nil || subtle.ConstantTimeCompare([]byte(row.str("controlToken")), []byte(r.Header.Get("X-Moss-Host-Token"))) != 1 {
		return &httpFailure{403, "Forbidden"}
	}
	path := strings.TrimPrefix(r.URL.Path, "/_moss-auth")
	method := r.Method
	id := row.str("id")
	if method == "GET" && path == "/web-config" {
		var domain any
		if d := u.computers.binding.Preview; d != "" {
			domain = d
		}
		return jsonReply(w, 200, record{"previewDomain": domain, "origin": u.computers.binding.Origin})
	}
	if method == "POST" {
		for k, v := range map[string]string{"/ports/register": "port", "/resources/register": "resource", "/oauth/register": "oauth"} {
			if path == k {
				return u.register(w, r, id, v)
			}
		}
	}
	access := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	identityCheck := func() error {
		identity, err := u.identity(r.Context(), access)
		if err != nil {
			return err
		}
		if identity.obj("user").str("id") != row.str("userId") || identity.obj("organization").str("id") != row.str("orgId") {
			return &httpFailure{403, "Host ownership mismatch"}
		}
		return nil
	}
	switch {
	case method == "POST" && (path == "/api/v1/hosts/enroll" || path == "/api/v1/hosts/heartbeat"):
		var body record
		if err = inputJSON(w, r, &body); err != nil {
			return err
		}
		if body.str("id") != id || body.str("kind") != "cloud" {
			return &httpFailure{403, "Host ownership mismatch"}
		}
		if path == "/api/v1/hosts/enroll" {
			if err = identityCheck(); err != nil {
				return err
			}
		}
		var result record
		if err = u.ask(r.Context(), method, path, access, body, &result); err != nil {
			return err
		}
		if model := result.obj("modelConfig"); model != nil {
			model["url"] = u.modelURL
		}
		return jsonReply(w, 200, result)
	case method == "GET" && (path == "/api/v1/server-apps" || path == "/api/v1/im/directory"),
		method == "POST" && (path == "/api/v1/im/session" || path == "/api/v1/im/direct-session" || path == "/api/v1/im/group-session"),
		(method == "DELETE" || method == "POST") && path == "/api/v1/server-app-bindings":
		if err = identityCheck(); err != nil {
			return err
		}
	case method == "POST" && appMCP.MatchString(path),
		method == "GET" && (path == "/api/v1/managed-resources/manifest" || managedDownload.MatchString(path) || path == "/api/v1/auth/me"),
		method == "POST" && (path == "/api/v1/hosts/"+id+"/usage" || validCommandPath(path, id) || path == "/api/v1/auth/login"),
		path == "/api/v1/bootstrap" || strings.HasPrefix(path, "/api/v1/agent-mail/"):
	default:
		return &httpFailure{404, "Not found"}
	}
	if strings.Contains(path, "..") || strings.Contains(path, "//") {
		return &httpFailure{400, "Invalid path"}
	}
	target, _ := url.Parse(u.computers.binding.Control)
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	proxy := httputil.ReverseProxy{Transport: u.control.Transport, FlushInterval: -1, Rewrite: func(p *httputil.ProxyRequest) {
		p.SetURL(target)
		p.Out.URL.Path = path
		p.Out.URL.RawPath = ""
		p.Out.Header = make(http.Header)
		for _, k := range []string{"Authorization", "Content-Type", "Accept", "Mcp-Protocol-Version"} {
			if v := r.Header.Get(k); v != "" {
				p.Out.Header.Set(k, v)
			}
		}
	}, ModifyResponse: func(res *http.Response) error {
		res.Header.Del("Set-Cookie")
		res.Header.Set("Cache-Control", "no-store")
		return nil
	}}
	proxy.ServeHTTP(w, r)
	return nil
}

var cmdID = regexp.MustCompile("^[A-Za-z0-9:_-]+$")

func validCommandPath(p, id string) bool {
	rest, ok := strings.CutPrefix(p, "/api/v1/hosts/"+id+"/commands/")
	return ok && cmdID.MatchString(rest)
}
