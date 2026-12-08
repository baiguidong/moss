package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"moss/cloud-worker/internal/cloudid"
)

var cookieValue = regexp.MustCompile("^[A-Za-z0-9_-]+$")
var secretValue = regexp.MustCompile("^[A-Za-z0-9_-]{43}$")
var oauthValue = regexp.MustCompile("^[A-Za-z0-9_-]{16,256}$")
var portValue = regexp.MustCompile("^[a-f0-9]{48}$")

func readInput(w http.ResponseWriter, r *http.Request, dst any) error {
	b, e := io.ReadAll(http.MaxBytesReader(w, r.Body, 64<<10))
	if e != nil {
		return httpError{413, "request too large"}
	}
	if len(b) > 0 && json.Unmarshal(b, dst) != nil {
		return httpError{400, "invalid JSON"}
	}
	return nil
}
func respond(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}
func fail(w http.ResponseWriter, err error, fallback int) {
	var he httpError
	if errors.As(err, &he) {
		fallback = he.status
	}
	respond(w, fallback, object{"error": err.Error()})
}
func (g *gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if e := g.handle(w, r); e != nil {
		fail(w, e, 503)
	}
}
func (g *gateway) public(ctx context.Context, kind, key string) (node, error) {
	list, e := nodes(g.db)
	if e != nil {
		return node{}, e
	}
	found := parallel(list, func(n node) bool {
		var out struct{ Found bool }
		_, e := g.call(ctx, n, "/v1/route", object{"kind": kind, "key": cloudid.Digest(key)}, &out, nil, 1500*time.Millisecond)
		return e == nil && out.Found
	})
	for i, b := range found {
		if b {
			return list[i], nil
		}
	}
	return node{}, nil
}
func (g *gateway) proxy(w http.ResponseWriter, r *http.Request, n node, cookie string, sc context.Context) error {
	tr, e := g.transport(n)
	if e != nil {
		return e
	}
	endpoint, e := url.Parse(n.Endpoint)
	if e != nil {
		return e
	}
	if sc != nil && r.Header.Get("Upgrade") != "" {
		ctx, cancel := context.WithCancel(r.Context())
		defer cancel()
		stop := context.AfterFunc(sc, cancel)
		defer stop()
		r = r.WithContext(ctx)
	}
	proxy := httputil.ReverseProxy{Transport: tr, FlushInterval: -1, Rewrite: func(p *httputil.ProxyRequest) {
		p.Out.URL.Scheme = endpoint.Scheme
		p.Out.URL.Host = endpoint.Host
		p.Out.Host = p.In.Host
		p.Out.URL.RawQuery = p.In.URL.RawQuery
		h := p.Out.Header
		h.Del("Authorization")
		h.Del("Proxy-Authorization")
		h.Del("Cookie")
		for key := range h {
			if strings.HasPrefix(strings.ToLower(key), "x-moss-") && !strings.EqualFold(key, "X-Moss-Generation") {
				h.Del(key)
			}
		}
		if cookie != "" {
			h.Set("Cookie", cookie)
		}
	}, ModifyResponse: func(res *http.Response) error { res.Header.Del("Set-Cookie"); return nil }, ErrorHandler: func(w http.ResponseWriter, _ *http.Request, _ error) {
		respond(w, 503, object{"error": "Worker unavailable"})
	}}
	proxy.ServeHTTP(w, r)
	return nil
}
func (g *gateway) asset(w http.ResponseWriter, r *http.Request, optional bool) bool {
	p := r.URL.Path
	switch p {
	case "/":
		p = "/index.html"
	case "/m", "/m/":
		p = "/m/index.html"
	}
	name := filepath.Join(g.renderer, filepath.FromSlash(p))
	f, e := os.Open(name)
	if e == nil {
		defer f.Close()
		info, err := f.Stat()
		if err == nil && info.Mode().IsRegular() {
			typ := mime.TypeByExtension(filepath.Ext(p))
			if filepath.Ext(p) == ".apk" {
				typ = "application/vnd.android.package-archive"
			}
			if typ != "" {
				w.Header().Set("Content-Type", typ)
			}
			w.Header().Set("Cache-Control", "no-store")
			http.ServeContent(w, r, info.Name(), info.ModTime(), f)
			return true
		}
	}
	if !optional {
		respond(w, 404, object{"error": "Not found"})
	}
	return false
}
func (g *gateway) handle(w http.ResponseWriter, r *http.Request) error {
	if e := g.lease(g.db); e != nil {
		return e
	}
	p := r.URL.Path
	if !strings.HasPrefix(r.RequestURI, "/") || strings.HasPrefix(p, "//") || strings.Contains(p, "\\") || path.Clean(p) != strings.TrimSuffix(p, "/") && p != "/" {
		return httpError{400, "Invalid request URL"}
	}
	for _, prefix := range []string{"/v1/", "/_moss-auth/", "/internal/", "/_cloud/"} {
		if strings.HasPrefix(p, prefix) {
			status := 403
			if prefix == "/v1/" || prefix == "/_moss-auth/" {
				status = 404
			}
			return httpError{status, http.StatusText(status)}
		}
	}
	if p == "/_moss/worker-join" && r.Method == "POST" {
		secret, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !ok || !secretValue.MatchString(secret) {
			return httpError{403, "需要加入凭据"}
		}
		var reg registration
		if e := readInput(w, r, &reg); e != nil {
			return e
		}
		v, e := g.redeem(r.Context(), secret, reg)
		if e == nil {
			respond(w, 200, v)
		}
		return e
	}
	host := strings.ToLower((&url.URL{Host: r.Host}).Hostname())
	domain := strings.ToLower(os.Getenv("MOSS_WEB_PREVIEW_DOMAIN"))
	var kind, key string
	var valid bool
	switch {
	case domain != "" && strings.HasSuffix(host, "."+domain):
		kind = "port"
		key = strings.TrimSuffix(host, "."+domain)
		valid = portValue.MatchString(key)
	case p == "/api/oauth/callback":
		kind = "oauth"
		key = r.URL.Query().Get("state")
		valid = oauthValue.MatchString(key)
	case strings.HasPrefix(p, "/_moss/resource/"):
		kind = "resource"
		var slash bool
		key, _, slash = strings.Cut(strings.TrimPrefix(p, "/_moss/resource/"), "/")
		valid = slash && secretValue.MatchString(key)
	}
	if kind != "" {
		if valid {
			n, e := g.public(r.Context(), kind, key)
			if e != nil {
				return e
			}
			if n.ID != "" {
				return g.proxy(w, r, n, "", nil)
			}
		}
		status := 404
		if kind == "oauth" {
			status = 400
		}
		return httpError{status, "云电脑链接已失效"}
	}
	w.Header().Set("Cache-Control", "no-store")
	switch p {
	case "/healthz":
		respond(w, 200, object{"ok": true, "mode": "cloud"})
		return nil
	case "/api/login", "/api/desktop/login":
		if r.Method == "POST" {
			return g.login(w, r)
		}
	case "/api/login/oidc", "/api/oidc/callback":
		if r.Method == "GET" {
			return g.oidc(w, r)
		}
	default:
		id, s := g.session(r)
		logout := p == "/api/logout" && r.Method == "POST" && r.Header.Get("Origin") == g.origin
		if logout {
			if err := g.revokeMobile(id); err != nil {
				return err
			}
		} else if s == nil && id != "" {
			var err error
			s, err = g.recoverMobile(r.Context(), id, nil)
			if err != nil {
				return err
			}
		}
		if s != nil {
			if s.mobile && p == "/api/auth" && r.Method == "GET" {
				return g.mobileAuth(w, r, id, s)
			}
			if r.Method == "GET" || r.Method == "HEAD" {
				if p == "/" && r.URL.Query().Get("window") == "cloud-environment" || p == "/m" || p == "/m/" || p == "/m/index.html" || p == "/m/Moss-Android.apk" {
					g.asset(w, r, false)
					return nil
				}
				if strings.HasPrefix(p, "/assets/") && g.asset(w, r, true) {
					return nil
				}
			}
			if logout {
				g.mu.Lock()
				g.forgetLocked(id)
				g.mu.Unlock()
				g.setCookie(w, "", -1)
			}
			w.Header().Del("Cache-Control")
			return g.proxy(w, r, s.node, s.cookie, s.ctx)
		}
	}
	if r.Method != "GET" && r.Method != "HEAD" && r.Header.Get("Origin") != g.origin {
		return httpError{403, "请求来源无效。"}
	}
	switch {
	case p == "/api/auth":
		respond(w, 200, object{"authenticated": false, "mode": "server", "managed": true, "hostUnavailable": false, "account": nil, "environment": nil})
	case p == "/api/logout" && r.Method == "POST":
		w.Header().Set("Clear-Site-Data", `"cache", "storage"`)
		g.setCookie(w, "", -1)
		respond(w, 200, object{"ok": true})
	case strings.HasPrefix(p, "/api/") || r.Method != "GET" && r.Method != "HEAD":
		return httpError{401, "请先登录。"}
	default:
		g.asset(w, r, false)
	}
	return nil
}
