package main

import (
	"context"
	"crypto/subtle"
	"database/sql"
	_ "embed"
	"errors"
	"html"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed share.html
var shareHTML string

type shareAttempt struct {
	count int
	until int64
}
type shareSession struct {
	token string
	until int64
}
type shareSessions struct {
	mu        sync.Mutex
	attempts  map[string]*shareAttempt
	sessions  map[string]shareSession
	verifying int
}

func sharePage(w http.ResponseWriter, status int, title, desc, token string) {
	nonce := randomURL(18)
	page := shareHTML
	if token == "" {
		before, tail, _ := strings.Cut(page, "{{FORM}}")
		_, after, _ := strings.Cut(tail, "{{END_FORM}}")
		page = before + after
	}
	page = strings.NewReplacer("{{FORM}}", "", "{{END_FORM}}", "", "{{TITLE}}", html.EscapeString(title), "{{DESCRIPTION}}", html.EscapeString(desc), "{{TOKEN}}", token, "{{NONCE}}", nonce).Replace(page)
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Content-Security-Policy", "default-src 'none'; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'")
	h.Set("Content-Length", strconv.Itoa(len(page)))
	w.WriteHeader(status)
	_, _ = w.Write([]byte(page))
}
func shareFailure(w http.ResponseWriter, err error, page bool) {
	var cloud *cloudFailure
	var auth *apiError
	status, code, msg := 503, "STORAGE_UNAVAILABLE", "文件服务暂时不可用，请稍后重试"
	if errors.As(err, &cloud) {
		status, code, msg = cloud.status, cloud.code, cloud.message
	} else if errors.As(err, &auth) {
		if auth.status == 401 {
			status, code, msg = 401, "UNAUTHENTICATED", "需要重新登录"
		}
		if auth.status == 403 {
			status, code, msg = 403, "FORBIDDEN", "暂无分享权限"
		}
	}
	w.Header().Del("Content-Disposition")
	w.Header().Del("ETag")
	if status == 429 {
		w.Header().Set("Retry-After", "600")
	}
	if page {
		desc := "请检查分享链接，或稍后重试。"
		if status == 410 {
			desc = "请联系分享者获取新的链接。"
		}
		sharePage(w, status, msg, desc, "")
	} else {
		cloudJSON(w, status, map[string]any{"error": map[string]string{"code": code, "message": msg}})
	}
}
func (s control) resolveShare(ctx context.Context, token string) (shareRow, cloudFile, *objectStore, error) {
	var row shareRow
	var f cloudFile
	missing := cloudErr(404, "SHARE_NOT_FOUND", "分享不存在")
	if !shareToken.MatchString(token) {
		return row, f, nil, missing
	}
	row, err := scanShare(s.db.QueryRowContext(ctx, "SELECT "+shareCols+" FROM cloud_shares WHERE tokenHash=?", tokenHash(token)))
	if errors.Is(err, sql.ErrNoRows) {
		return row, f, nil, missing
	}
	if err != nil {
		return row, f, nil, err
	}
	f, state, err := shareFile(ctx, s.db, row)
	if err != nil {
		return row, f, nil, err
	}
	if state != "active" {
		msg := map[string]string{"expired": "分享已过期", "revoked": "分享已取消", "unavailable": "分享文件已失效"}[state]
		return row, f, nil, cloudErr(410, "SHARE_"+strings.ToUpper(state), msg)
	}
	u, _, err := identity(ctx, s.db, row.Owner, row.Org)
	if err != nil || u.Status != "active" || !hasScope(u.Scopes, "cloud-storage:read") || !hasScope(u.Scopes, "cloud-storage:share") {
		return row, f, nil, cloudErr(410, "SHARE_UNAVAILABLE", "分享文件已失效")
	}
	o, state := s.cloudState(ctx)
	if state != "ready" {
		return row, f, nil, cloudErr(503, "STORAGE_"+strings.ToUpper(state), "Cloud storage is "+state)
	}
	return row, f, o, nil
}
func shareBusy() error { return cloudErr(429, "SHARE_RATE_LIMIT", "验证繁忙，请稍后重试") }
func (m *shareSessions) attempt(key string, max int) (*shareAttempt, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := time.Now().UnixMilli()
	for k, v := range m.attempts {
		if v.until <= now {
			delete(m.attempts, k)
		}
	}
	if m.attempts == nil {
		m.attempts = map[string]*shareAttempt{}
	}
	v := m.attempts[key]
	if v == nil {
		if len(m.attempts) >= 10000 {
			return nil, shareBusy()
		}
		v = &shareAttempt{until: now + 600000}
		m.attempts[key] = v
	}
	if v.count >= max {
		return nil, cloudErr(429, "SHARE_RATE_LIMIT", "尝试次数过多，请 10 分钟后重试")
	}
	v.count++
	return v, nil
}
func (m *shareSessions) checkCode(code string, row shareRow) error {
	if row.CodeHash == nil {
		return nil
	}
	invalid := cloudErr(403, "SHARE_CODE_INVALID", "分享码不正确")
	if !shareCode.MatchString(code) {
		return invalid
	}
	m.mu.Lock()
	if m.verifying >= 4 {
		m.mu.Unlock()
		return shareBusy()
	}
	m.verifying++
	m.mu.Unlock()
	defer func() { m.mu.Lock(); m.verifying--; m.mu.Unlock() }()
	actual, err := shareCodeHash(code, row.TokenHash)
	if err != nil {
		return err
	}
	if subtle.ConstantTimeCompare([]byte(actual), []byte(*row.CodeHash)) != 1 {
		return invalid
	}
	return nil
}
func (m *shareSessions) valid(row shareRow, session string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	v := m.sessions[tokenHash(session)]
	return v.token == row.TokenHash && v.until > time.Now().UnixMilli()
}
func (s control) verifyShare(ctx context.Context, token, code, peer string) (string, error) {
	m := s.shareSessions
	p, err := m.attempt("peer:"+peer, 100)
	if err != nil {
		return "", err
	}
	sh, err := m.attempt("share:"+tokenHash(token), 10)
	if err != nil {
		return "", err
	}
	row, _, _, err := s.resolveShare(ctx, token)
	if err != nil {
		return "", err
	}
	if err := m.checkCode(code, row); err != nil {
		return "", err
	}
	if _, _, _, err := s.resolveShare(ctx, token); err != nil {
		return "", err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	now := time.Now().UnixMilli()
	for k, v := range m.sessions {
		if v.until <= now {
			delete(m.sessions, k)
		}
	}
	if m.sessions == nil {
		m.sessions = map[string]shareSession{}
	}
	if len(m.sessions) >= 10000 {
		return "", shareBusy()
	}
	session := randomURL(32)
	until := now + 1800000
	if row.Expires != nil {
		until = min(until, *row.Expires)
	}
	m.sessions[tokenHash(session)] = shareSession{row.TokenHash, until}
	p.count--
	sh.count--
	return session, nil
}
func (s control) publicShare(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/s/"), "/")
	token := parts[0]
	w.Header().Set("Referrer-Policy", "no-referrer")
	attachmentPath := len(parts) == 3 && parts[1] == "attachments" && shareID.MatchString(parts[2])
	if !shareToken.MatchString(token) || !attachmentPath && (len(parts) > 2 || len(parts) == 2 && parts[1] != "verify" && parts[1] != "download") {
		shareFailure(w, cloudErr(404, "SHARE_NOT_FOUND", "分享不存在"), true)
		return
	}
	if attachmentPath {
		s.publicSessionShareAttachment(w, r, token, parts[2])
		return
	}
	if len(parts) == 1 && s.publicSessionShareIfPresent(w, r, token) {
		return
	}
	verify := len(parts) == 2 && parts[1] == "verify"
	if verify && r.Method == "POST" {
		if !strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
			shareFailure(w, cloudErr(415, "INVALID_INPUT", "请使用分享页面验证"), false)
			return
		}
		f, err := readCloudBody(r, "accessCode")
		if err != nil {
			shareFailure(w, err, false)
			return
		}
		peer, _, err := net.SplitHostPort(r.RemoteAddr)
		if err != nil {
			peer = r.RemoteAddr
		}
		session, err := s.verifyShare(r.Context(), token, stringField(f, "accessCode"), peer)
		if err != nil {
			shareFailure(w, err, false)
			return
		}
		secure := ""
		if r.TLS != nil || strings.HasPrefix(s.c.Server.PublicURL, "https:") {
			secure = "; Secure"
		}
		w.Header().Set("Set-Cookie", "moss_share="+session+"; Path=/s/"+token+"; HttpOnly; SameSite=Strict; Max-Age=1800"+secure)
		cloudJSON(w, 200, map[string]bool{"ok": true})
		return
	}
	if verify || r.Method != "GET" && r.Method != "HEAD" {
		shareFailure(w, cloudErr(405, "METHOD_NOT_ALLOWED", "不支持此操作"), !verify)
		return
	}
	row, f, o, err := s.resolveShare(r.Context(), token)
	if err != nil {
		shareFailure(w, err, true)
		return
	}
	session := ""
	if cookie, err := r.Cookie("moss_share"); err == nil {
		session = cookie.Value
	}
	if row.CodeHash != nil && !s.shareSessions.valid(row, session) {
		sharePage(w, 200, f.Name, "输入分享码即可下载，无需登录 Moss。", token)
		return
	}
	// Public downloads revalidate the stored share and owner permissions during streaming.
	owner := &accessClaims{Organization: row.Org, Subject: row.Owner}
	err = s.download(w, r, o, owner, f, func(ctx context.Context) error {
		row, _, _, err := s.resolveShare(ctx, token)
		if err != nil {
			return err
		}
		if row.CodeHash != nil && !s.shareSessions.valid(row, session) {
			return cloudErr(403, "SHARE_SESSION_EXPIRED", "请重新输入分享码")
		}
		return nil
	})
	if err != nil {
		var failure *cloudFailure
		if errors.As(err, &failure) && failure.status == 412 {
			err = cloudErr(412, "REVISION_CHANGED", "文件内容已变化，请重新下载")
		}
		shareFailure(w, err, true)
	}
}
