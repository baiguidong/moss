package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"moss/cloud-worker/internal/cloudid"
)

type session struct {
	node             node
	envID, cookie    string
	mobile           bool
	created, expires time.Time
	ctx              context.Context
	cancel           context.CancelFunc
}
type oidcLogin struct {
	verifier, returnTo string
	expires            time.Time
}
type limit struct {
	count int
	until time.Time
}
type tokenResponse struct {
	Refresh        string `json:"refresh_token"`
	RefreshSeconds int    `json:"refresh_token_expires_in"`
	SessionSeconds int    `json:"session_expires_in"`
	Access         string `json:"access_token"`
	Seconds        int    `json:"expires_in"`
}

func (g *gateway) forgetLocked(id string) {
	if s := g.sessions[id]; s != nil {
		s.cancel()
		delete(g.sessions, id)
	}
}
func (g *gateway) expire() {
	g.mu.Lock()
	defer g.mu.Unlock()
	now := time.Now()
	_, _ = g.db.Exec("DELETE FROM mobile_sessions WHERE expires<=?", now.Unix())
	for id, s := range g.sessions {
		if !s.expires.After(now) {
			g.forgetLocked(id)
		}
	}
	for id, t := range g.pending {
		if !t.expires.After(now) {
			delete(g.pending, id)
		}
	}
	for ip, l := range g.attempts {
		if !l.until.After(now) {
			delete(g.attempts, ip)
		}
	}
}
func (g *gateway) session(r *http.Request) (string, *session) {
	c, e := r.Cookie("moss_cloud")
	if e != nil {
		return "", nil
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	s := g.sessions[c.Value]
	if s != nil && !s.expires.After(time.Now()) {
		g.forgetLocked(c.Value)
		return c.Value, nil
	}
	return c.Value, s
}
func (g *gateway) authCall(ctx context.Context, path, bearer, contentType string, body io.Reader, out any) error {
	method := "GET"
	if body != nil {
		method = "POST"
	}
	req, e := http.NewRequestWithContext(ctx, method, g.auth+path, body)
	if e != nil {
		return e
	}
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	client := http.Client{Timeout: 10 * time.Second, CheckRedirect: noRedirect}
	resp, e := client.Do(req)
	if e != nil {
		return e
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		if path == "/oidc/token" && resp.StatusCode == 400 {
			var detail struct{ Error string }
			if json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&detail) == nil && detail.Error == "invalid_grant" {
				return errInvalidRefresh
			}
		}
		status := 401
		if resp.StatusCode >= 500 {
			status = 503
		}
		if path == "/api/v1/hosts" && resp.StatusCode >= 400 {
			status = resp.StatusCode
		}
		return httpError{status, "账号或登录状态无效。"}
	}
	return json.NewDecoder(io.LimitReader(resp.Body, 16<<20)).Decode(out)
}
func (g *gateway) establishSession(ctx context.Context, t tokenResponse, management bool, id, expectedEnv string) (*session, error) {

	if t.Access == "" {
		return nil, httpError{401, "认证中心未返回凭据"}
	}
	var me struct{ User, Organization struct{ ID string } }
	if e := g.authCall(ctx, "/api/v1/auth/me", t.Access, "", nil, &me); e != nil {
		return nil, e
	}
	if me.User.ID == "" {
		return nil, errors.New("invalid user identity")
	}
	owner := cloudid.Key(me.Organization.ID, me.User.ID)
	envID := cloudid.Environment(owner)
	if expectedEnv != "" && envID != expectedEnv {
		return nil, httpError{403, "登录账号已变更"}
	}
	var permissions struct {
		Hosts []struct {
			ID     string
			Access struct {
				Allowed *bool
				Reason  string
			}
		}
	}
	if e := g.authCall(ctx, "/api/v1/hosts", t.Access, "", nil, &permissions); e != nil {
		return nil, e
	}
	for _, host := range permissions.Hosts {
		if host.ID == envID && host.Access.Allowed != nil && !*host.Access.Allowed {
			msg := host.Access.Reason
			if msg == "" {
				msg = "云电脑已停用"
			}
			return nil, httpError{403, msg}
		}
	}
	n, e := g.place(ctx, owner)
	if e != nil {
		return nil, e
	}
	if e = g.syncTarget(ctx, n); e != nil {
		var upstream httpError
		if !errors.As(e, &upstream) || upstream.status != 404 {
			return nil, e
		}
	}
	h, e := g.call(ctx, n, "/api/desktop/login", object{"management": management}, nil, http.Header{"Origin": {g.origin}, "Authorization": {"Bearer " + t.Access}}, 6*time.Minute)
	if e != nil {
		return nil, e
	}
	var cookie string
	for _, c := range (&http.Response{Header: h}).Cookies() {
		if c.Name == "moss_cloud" && cookieValue.MatchString(c.Value) {
			cookie = "moss_cloud=" + c.Value
			break
		}
	}
	if cookie == "" {
		return nil, errors.New("Worker did not establish a cloud session")
	}
	if t.Seconds == 0 {
		t.Seconds = 3600
	}
	now := time.Now()
	persistent := t.Refresh != "" && t.SessionSeconds > 0 && t.RefreshSeconds > 0 && !management
	lifetime := min(t.Seconds, 43200)
	if persistent {
		lifetime = min(lifetime, 3600)
	}
	expires := now.Add(time.Duration(lifetime) * time.Second)

	g.mu.Lock()
	defer g.mu.Unlock()
	if expectedEnv != "" {
		var remembered bool
		if err := g.db.QueryRow("SELECT EXISTS(SELECT 1 FROM mobile_sessions WHERE id=? AND env=? AND expires>?)", cloudid.Digest(id), envID, time.Now().Unix()).Scan(&remembered); err != nil {
			return nil, err
		}
		if !remembered {
			return nil, nil
		}
	}
	if len(g.sessions) >= 1000 {
		var oldest string
		for k, s := range g.sessions {
			if oldest == "" || s.created.Before(g.sessions[oldest].created) {
				oldest = k
			}
		}
		g.forgetLocked(oldest)
	}
	if persistent && expectedEnv == "" {
		if err := g.rememberMobile(id, envID, t); err != nil {
			return nil, err
		}
	}
	sc, cancel := context.WithCancel(g.ctx)
	g.forgetLocked(id)
	s := &session{node: n, envID: envID, cookie: cookie, created: now, expires: expires, ctx: sc, cancel: cancel, mobile: persistent}
	g.sessions[id] = s
	return s, nil
}
func (g *gateway) setCookie(w http.ResponseWriter, id string, maxAge int) {
	http.SetCookie(w, &http.Cookie{Name: "moss_cloud", Value: id, Path: "/", HttpOnly: true, Secure: strings.HasPrefix(g.origin, "https:"), SameSite: http.SameSiteStrictMode, MaxAge: maxAge})
}
func redirect(w http.ResponseWriter, to string) { w.Header().Set("Location", to); w.WriteHeader(303) }
func (g *gateway) oidc(w http.ResponseWriter, r *http.Request) error {
	q := r.URL.Query()
	clientID := env("MOSS_OIDC_WEB_CLIENT_ID", "moss-web")
	callback := g.origin + "/api/oidc/callback"
	if r.URL.Path == "/api/login/oidc" {
		state, verifier := randomID(32), randomID(48)
		dest := "/"
		if q.Get("returnTo") == "/m" {
			dest = "/m"
		}
		g.mu.Lock()
		g.pending[state] = oidcLogin{verifier, dest, time.Now().Add(10 * time.Minute)}
		g.mu.Unlock()
		sum := sha256.Sum256([]byte(verifier))
		params := url.Values{"client_id": {clientID}, "redirect_uri": {callback}, "response_type": {"code"}, "scope": {"openid profile email"}, "state": {state}, "code_challenge": {base64.RawURLEncoding.EncodeToString(sum[:])}, "code_challenge_method": {"S256"}}
		redirect(w, env("MOSS_OIDC_ISSUER", g.origin)+"/oidc/authorize?"+params.Encode())
		return nil
	}
	if len(r.URL.RawQuery) > 8192 || len(q["state"]) != 1 || len(q["code"]) > 1 {
		return httpError{400, "OIDC 回调格式无效。"}
	}
	state := q.Get("state")
	g.mu.Lock()
	tx, ok := g.pending[state]
	delete(g.pending, state)
	g.mu.Unlock()
	if !ok || time.Now().After(tx.expires) {
		return httpError{400, "OIDC 登录已过期，请重试。"}
	}
	if q.Get("error") != "" {
		if tx.returnTo == "/m" && q.Get("error") == "access_denied" {
			redirect(w, "/m")
			return nil
		}
		return httpError{400, "OIDC 登录未完成。"}
	}
	form := url.Values{"grant_type": {"authorization_code"}, "client_id": {clientID}, "redirect_uri": {callback}, "code": {q.Get("code")}, "code_verifier": {tx.verifier}}
	if s := os.Getenv("MOSS_OIDC_WEB_CLIENT_SECRET"); s != "" {
		form.Set("client_secret", s)
	}
	var tok tokenResponse
	if e := g.authCall(r.Context(), "/oidc/token", "", "application/x-www-form-urlencoded", strings.NewReader(form.Encode()), &tok); e != nil {
		return e
	}
	id := randomID(32)
	if tx.returnTo != "/m" {
		tok.Refresh = ""
	}
	s, e := g.establishSession(r.Context(), tok, false, id, "")
	if e != nil {
		return e
	}
	age := 0
	if tx.returnTo == "/m" {
		age = max(1, int(time.Until(s.expires).Seconds()))
		if s.mobile {
			age = tok.SessionSeconds
		}
	}
	g.setCookie(w, id, age)
	redirect(w, tx.returnTo)
	return nil
}
func (g *gateway) login(w http.ResponseWriter, r *http.Request) error {
	if r.Header.Get("Origin") != g.origin {
		return httpError{403, "请求来源无效。"}
	}
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	g.mu.Lock()
	l := g.attempts[ip]
	if !l.until.After(time.Now()) {
		l = limit{until: time.Now().Add(time.Minute)}
	}
	l.count++
	g.attempts[ip] = l
	g.mu.Unlock()
	if l.count > 100 {
		return httpError{429, "登录尝试过多。"}
	}
	var in struct {
		Username, Password, Token string
		Management                bool
	}
	if err := readInput(w, r, &in); err != nil {
		return err
	}
	var t tokenResponse
	if r.URL.Path == "/api/desktop/login" {
		parts := strings.Fields(r.Header.Get("Authorization"))
		if len(parts) != 2 || parts[0] != "Bearer" {
			return httpError{401, "需要企业账号授权。"}
		}
		t.Access = parts[1]
	} else {
		body, _ := json.Marshal(object{"username": in.Username, "password": in.Password, "token": in.Token})
		if e := g.authCall(r.Context(), "/api/v1/auth/login", "", "application/json", bytes.NewReader(body), &t); e != nil {
			return e
		}
	}
	id := randomID(32)
	t.Refresh = ""
	_, e := g.establishSession(r.Context(), t, in.Management, id, "")
	if e != nil {
		return e
	}
	g.setCookie(w, id, 0)
	respond(w, 200, object{"ok": true, "reload": true})
	return nil
}
