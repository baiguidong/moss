package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"html/template"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

const oauthGone = "授权请求无效或已过期，请返回 Moss 客户端重新认证。"

var statePattern = regexp.MustCompile("^[a-zA-Z0-9_-]{16,128}$")
var verifierPattern = regexp.MustCompile("^[a-zA-Z0-9._~-]{43,128}$")

//go:embed authorize.html
var loginHTML string
var loginPage = template.Must(template.New("authorize").Parse(loginHTML))

type loginView struct {
	Transaction, Login, Error, Title, Redirect, Nonce string
	Mobile                                            bool
}
type oauthService struct {
	db *sql.DB
	c  config
}

func oauthErr(status int, message string) error { return &apiError{status, message, true} }
func randomURL(size int) string {
	raw := make([]byte, size)
	rand.Read(raw)
	return base64.RawURLEncoding.EncodeToString(raw)
}
func validCallback(raw string, registered []string) (string, error) {
	value := strings.TrimSpace(raw)
	u, err := url.Parse(value)
	if err != nil || u.Host == "" {
		return "", oauthErr(400, "Invalid redirect_uri")
	}
	plain := u.User == nil && u.RawQuery == "" && !u.ForceQuery && u.Fragment == "" && !strings.Contains(value, "#")
	if plain && (u.Scheme == "http" || u.Scheme == "https") && slices.Contains(registered, u.String()) {
		return u.String(), nil
	}
	port, e := strconv.Atoi(u.Port())
	if plain && u.Scheme == "http" && (u.Hostname() == "127.0.0.1" || u.Hostname() == "::1") && e == nil && port > 0 && port <= 65535 && port != 80 && u.EscapedPath() == "/callback" {
		return u.String(), nil
	}
	return "", oauthErr(400, "redirect_uri must be an HTTP loopback URL with a port and /callback path")
}
func withParams(path string, query url.Values) string {
	return path + "?" + query.Encode()
}
func oauthRedirect(w http.ResponseWriter, loc string) {
	w.Header().Set("Location", loc)
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.WriteHeader(303)
}
func sendLogin(w http.ResponseWriter, r *http.Request, v loginView, status int) {
	action := "'none'"
	v.Title = "重新登录"
	v.Mobile = strings.Contains(r.UserAgent(), " MossAndroid/")
	v.Nonce = randomURL(18)
	if v.Transaction != "" {
		action = "'self' " + v.Redirect
		v.Title = "登录到 Moss Server"
	}
	var b bytes.Buffer
	if err := loginPage.Execute(&b, v); err != nil {
		sendError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-"+v.Nonce+"'; form-action "+action+"; base-uri 'none'; frame-ancestors 'none'")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Length", strconv.Itoa(b.Len()))
	w.WriteHeader(status)
	_, _ = w.Write(b.Bytes())
}
func readForm(w http.ResponseWriter, r *http.Request, limit int64) (url.Values, error) {
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "application/x-www-form-urlencoded") {
		return nil, oauthErr(415, "OAuth authorization form must be URL encoded")
	}
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err != nil {
		return nil, oauthErr(413, "Request body too large")
	}
	values, err := url.ParseQuery(string(raw))
	if err != nil {
		return nil, oauthErr(400, "Invalid authorization form")
	}
	return values, nil
}
func (o oauthService) start(ctx context.Context, redirect, state, challenge, method string) (map[string]any, error) {
	if method != "S256" {
		return nil, oauthErr(400, "code_challenge_method must be S256")
	}
	uri, err := validCallback(redirect, o.c.OIDC.WebCallbacks)
	if err != nil {
		return nil, err
	}
	state = strings.TrimSpace(state)
	challenge = strings.TrimSpace(challenge)
	if !statePattern.MatchString(state) {
		return nil, oauthErr(400, "Invalid state")
	}
	if !refreshPattern.MatchString(challenge) {
		return nil, oauthErr(400, "Invalid code_challenge")
	}
	tx, err := beginWrite(ctx, o.db, o.c.Database.Driver)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	now := time.Now().UnixMilli()
	for _, table := range []string{"oauth_authorization_requests", "oauth_authorization_codes"} {
		if _, err := tx.ExecContext(ctx, "DELETE FROM "+table+" WHERE expires_at<=?", now); err != nil {
			return nil, err
		}
	}
	var count int
	if err := tx.QueryRowContext(ctx, "SELECT (SELECT COUNT(*) FROM oauth_authorization_requests)+(SELECT COUNT(*) FROM oauth_authorization_codes)").Scan(&count); err != nil {
		return nil, err
	}
	if count >= 1000 {
		return nil, oauthErr(503, "认证请求过多，请稍后重试。")
	}
	id := randomURL(32)
	if _, err := tx.ExecContext(ctx, "INSERT INTO oauth_authorization_requests (id,redirect_uri,state,code_challenge,expires_at,password_attempts) VALUES (?,?,?,?,?,0)", id, uri, state, challenge, now+600000); err != nil {
		return nil, err
	}
	return map[string]any{"authorization_url": "/api/v1/auth/oauth/authorize/" + id, "expires_in": 600}, tx.Commit()
}
func (o oauthService) show(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("transaction")
	var redirect string
	err := o.db.QueryRowContext(r.Context(), "SELECT redirect_uri FROM oauth_authorization_requests WHERE id=? AND expires_at>?", id, time.Now().UnixMilli()).Scan(&redirect)
	if errors.Is(err, sql.ErrNoRows) {
		sendLogin(w, r, loginView{Error: "这个登录页面已使用或已过期，请重新打开登录页。"}, 404)
		return
	}
	if err != nil {
		sendError(w, err)
		return
	}
	sendLogin(w, r, loginView{Transaction: id, Redirect: redirect}, 200)
}
func (o oauthService) authorize(w http.ResponseWriter, r *http.Request) {
	f, err := readForm(w, r, 8192)
	if err != nil {
		sendError(w, err)
		return
	}
	id := strings.TrimSpace(f.Get("transaction_id"))
	ctx := r.Context()
	tx, err := beginWrite(ctx, o.db, o.c.Database.Driver)
	if err != nil {
		sendError(w, err)
		return
	}
	defer tx.Rollback()
	var redirect, state, challenge string
	var attempts int
	now := time.Now().UnixMilli()
	err = tx.QueryRowContext(ctx, "SELECT redirect_uri,state,code_challenge,password_attempts FROM oauth_authorization_requests WHERE id=? AND expires_at>?", id, now).Scan(&redirect, &state, &challenge, &attempts)
	cancel := f.Get("action") == "cancel"
	if errors.Is(err, sql.ErrNoRows) {
		if cancel {
			sendError(w, oauthErr(404, oauthGone))
		} else {
			sendLogin(w, r, loginView{Error: "这个登录页面已使用或已过期，请重新打开登录页。"}, 404)
		}
		return
	}
	if err != nil {
		sendError(w, err)
		return
	}
	removeRequest := func() error {
		_, err := tx.ExecContext(ctx, "DELETE FROM oauth_authorization_requests WHERE id=?", id)
		return err
	}
	params := url.Values{"state": {state}}
	if cancel {
		params.Set("error", "access_denied")
	} else {
		if attempts >= 5 {
			if err := removeRequest(); err != nil {
				sendError(w, err)
				return
			}
			if err := tx.Commit(); err != nil {
				sendError(w, err)
				return
			}
			sendLogin(w, r, loginView{Error: "登录尝试次数过多，请重新打开登录页。"}, 429)
			return
		}
		login := strings.TrimSpace(f.Get("login_identifier"))
		field := "username"
		if strings.Contains(login, "@") {
			field = "email"
		}
		identifier, _ := json.Marshal(login)
		password, _ := json.Marshal(f.Get("password"))
		user, org, err := passwordIdentity(ctx, tx, map[string]json.RawMessage{field: identifier, "password": password}, now)
		if err != nil {
			var ae *apiError
			if !errors.As(err, &ae) || (ae.status != 400 && ae.status != 401 && ae.status != 409) {
				sendError(w, err)
				return
			}
			if _, err := tx.ExecContext(ctx, "UPDATE oauth_authorization_requests SET password_attempts=password_attempts+1 WHERE id=?", id); err != nil {
				sendError(w, err)
				return
			}
			if err := tx.Commit(); err != nil {
				sendError(w, err)
				return
			}
			message := "用户名、邮箱或密码不正确。"
			switch ae.status {
			case 400:
				message = "请输入用户名或邮箱，并填写密码。"
			case 409:
				message = "账号有重名，请联系管理员处理。"
			}
			sendLogin(w, r, loginView{Transaction: id, Redirect: redirect, Login: login, Error: message}, ae.status)
			return
		}
		code := randomURL(32)
		_, err = tx.ExecContext(ctx, "INSERT INTO oauth_authorization_codes (code,redirect_uri,state,code_challenge,user_id,org_id,expires_at) VALUES (?,?,?,?,?,?,?)", code, redirect, state, challenge, user, org, now+120000)
		if err != nil {
			sendError(w, err)
			return
		}
		params.Set("code", code)
	}
	if err := removeRequest(); err != nil {
		sendError(w, err)
		return
	}
	if err := tx.Commit(); err != nil {
		sendError(w, err)
		return
	}
	oauthRedirect(w, withParams(redirect, params))
}
func (o oauthService) exchange(ctx context.Context, client, code, redirect, verifier string, noPKCE bool) (sessionResult, error) {
	var result sessionResult
	code = strings.TrimSpace(code)
	if !refreshPattern.MatchString(code) {
		return result, oauthErr(400, "Invalid code")
	}
	tx, err := beginWrite(ctx, o.db, o.c.Database.Driver)
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	var uri, challenge, id, orgID string
	now := time.Now().UnixMilli()
	err = tx.QueryRowContext(ctx, "SELECT redirect_uri,code_challenge,user_id,org_id FROM oauth_authorization_codes WHERE code=? AND expires_at>?", code, now).Scan(&uri, &challenge, &id, &orgID)
	if errors.Is(err, sql.ErrNoRows) {
		return result, oauthErr(400, "授权码无效或已过期，请重新认证。")
	}
	if err != nil {
		return result, err
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM oauth_authorization_codes WHERE code=?", code); err != nil {
		return result, err
	}
	canonical, decision := validCallback(redirect, o.c.OIDC.WebCallbacks)
	verifier = strings.TrimSpace(verifier)
	sum := sha256.Sum256([]byte(verifier))
	matches := verifierPattern.MatchString(verifier) && subtle.ConstantTimeCompare([]byte(challenge), []byte(base64.RawURLEncoding.EncodeToString(sum[:]))) == 1
	if decision == nil && (canonical != uri || !(matches || noPKCE && verifier == "")) {
		decision = oauthErr(400, "授权码校验失败，请重新认证。")
	}
	if decision == nil {
		u, org, e := identity(ctx, tx, id, orgID)
		switch {
		case errors.Is(e, sql.ErrNoRows) || e == nil && u.Status != "active":
			decision = oauthErr(403, "OAuth user is disabled")
		case e != nil:
			return result, e
		default:
			if _, err = tx.ExecContext(ctx, "UPDATE users SET last_login_at=? WHERE id=?", now, id); err != nil {
				return result, err
			}
			u.LastLoginAt = &now
			if _, err = tx.ExecContext(ctx, "DELETE FROM oauth_refresh_tokens WHERE absolute_expires_at<=?", now); err != nil {
				return result, err
			}
			result, err = issueSession(ctx, tx, o.c.Auth, u, org, client, uuid.NewString(), now+o.c.Auth.SessionMaxTtlSec*1000, now)
			if err != nil {
				return result, err
			}
		}
	}
	if err = tx.Commit(); err != nil {
		return result, err
	}
	return result, decision
}
func (o oauthService) revoke(ctx context.Context, token, client string) error {
	if !refreshPattern.MatchString(token) {
		return nil
	}
	tx, err := beginWrite(ctx, o.db, o.c.Database.Driver)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var session string
	err = tx.QueryRowContext(ctx, "SELECT session_id FROM oauth_refresh_tokens WHERE token_hash=? AND client_id=?", tokenHash(token), client).Scan(&session)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "UPDATE oauth_refresh_tokens SET revoked=1 WHERE session_id=?", session); err != nil {
		return err
	}
	return tx.Commit()
}
func (o oauthService) legacy(w http.ResponseWriter, r *http.Request) {
	fields, err := readLimitedObject(w, r, 4096)
	if err != nil {
		noStore(w)
		sendError(w, err)
		return
	}
	get := func(k string) string { return stringField(fields, k) }
	var result any
	switch r.URL.Path {
	case "/api/v1/auth/oauth/start":
		result, err = o.start(r.Context(), get("redirect_uri"), get("state"), get("code_challenge"), get("code_challenge_method"))
	case "/api/v1/auth/oauth/exchange":
		result, err = o.exchange(r.Context(), o.c.OIDC.DesktopClientID, get("code"), get("redirect_uri"), get("code_verifier"), false)
	case "/api/v1/auth/oauth/revoke":
		err = o.revoke(r.Context(), get("refresh_token"), o.c.OIDC.DesktopClientID)
		result = map[string]any{}
	case "/api/v1/auth/oauth/cancel":
		result, err = o.cancel(r.Context(), get("redirect_uri"), get("state"), get("code"))
	}
	if err != nil {
		sendError(w, err)
		return
	}
	noStore(w)
	writeJSON(w, 200, result)
}
func (o oauthService) cancel(ctx context.Context, redirect, state, code string) (any, error) {
	if !statePattern.MatchString(state) {
		return nil, oauthErr(400, "Invalid state")
	}
	uri, err := validCallback(redirect, o.c.OIDC.WebCallbacks)
	if err != nil {
		return nil, err
	}
	if code != "" && !refreshPattern.MatchString(code) {
		return nil, oauthErr(400, "Invalid code")
	}
	tx, err := beginWrite(ctx, o.db, o.c.Database.Driver)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	canceled := false
	for _, table := range []string{"oauth_authorization_requests", "oauth_authorization_codes"} {
		predicate := "state=?"
		args := []any{uri, state}
		if table == "oauth_authorization_codes" && code != "" {
			predicate = "(state=? OR code=?)"
			args = append(args, code)
		}
		res, err := tx.ExecContext(ctx, "DELETE FROM "+table+" WHERE redirect_uri=? AND "+predicate, args...)
		if err != nil {
			return nil, err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return nil, err
		}
		canceled = canceled || n > 0
	}
	return map[string]bool{"canceled": canceled}, tx.Commit()
}
