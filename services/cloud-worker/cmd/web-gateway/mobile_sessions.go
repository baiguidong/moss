package main

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"moss/cloud-worker/internal/cloudid"
)

// Encrypt the refresh token with the random browser cookie. The persisted
// record alone contains neither a usable cookie nor its decryption key.
func mobileCipher(id string) cipher.AEAD {
	key := sha256.Sum256([]byte("moss-mobile-refresh:" + id))
	block, err := aes.NewCipher(key[:])
	if err != nil {
		panic(err)
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		panic(err)
	}
	return aead
}
func sealRefresh(id, token string) []byte {
	aead := mobileCipher(id)
	nonce := make([]byte, aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		panic(err)
	}
	return aead.Seal(nonce, nonce, []byte(token), nil)
}
func openRefresh(id string, data []byte) (string, error) {
	aead := mobileCipher(id)
	n := aead.NonceSize()
	if len(data) < n {
		return "", errors.New("invalid mobile session record")
	}
	value, err := aead.Open(nil, data[:n], data[n:], nil)
	return string(value), err
}
func (g *gateway) rememberMobile(id, envID string, t tokenResponse) error {
	_, err := g.db.Exec("INSERT INTO mobile_sessions(id,env,refresh,expires) VALUES(?,?,?,?)", cloudid.Digest(id), envID, sealRefresh(id, t.Refresh), time.Now().Add(time.Duration(min(t.SessionSeconds, t.RefreshSeconds))*time.Second).Unix())
	return err
}
func (g *gateway) mobileForm() url.Values {
	form := url.Values{"client_id": {env("MOSS_OIDC_WEB_CLIENT_ID", "moss-web")}}
	if secret := os.Getenv("MOSS_OIDC_WEB_CLIENT_SECRET"); secret != "" {
		form.Set("client_secret", secret)
	}
	return form
}
func (g *gateway) mobileLock(id string) func() {
	digest := sha256.Sum256([]byte(id))
	lock := &g.mobileLocks[int(digest[0])%len(g.mobileLocks)]
	lock.Lock()
	return lock.Unlock
}

// recoverMobile serializes refresh-token rotation per browser. Persist the new
// grant before contacting the worker so a worker outage can be retried.
func (g *gateway) recoverMobile(ctx context.Context, id string, previous *session) (*session, error) {
	if !secretValue.MatchString(id) {
		return nil, nil
	}
	unlock := g.mobileLock(id)
	defer unlock()
	g.mu.Lock()
	current := g.sessions[id]
	g.mu.Unlock()
	if current != nil && current != previous && time.Now().Before(current.expires) {
		return current, nil
	}
	key := cloudid.Digest(id)
	var sealed []byte
	var envID string
	err := g.db.QueryRowContext(ctx, "SELECT env,refresh FROM mobile_sessions WHERE id=? AND expires>?", key, time.Now().Unix()).Scan(&envID, &sealed)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	token, err := openRefresh(id, sealed)
	if err != nil {
		return nil, err
	}
	form := g.mobileForm()
	form.Set("grant_type", "refresh_token")
	form.Set("refresh_token", token)
	// Complete the rotation even if the initiating browser request disconnects.
	var next tokenResponse
	err = g.authCall(g.ctx, "/oidc/token", "", "application/x-www-form-urlencoded", strings.NewReader(form.Encode()), &next)
	if errors.Is(err, errInvalidRefresh) {
		_, err = g.db.Exec("DELETE FROM mobile_sessions WHERE id=?", key)
		g.mu.Lock()
		g.forgetLocked(id)
		g.mu.Unlock()
		return nil, err
	}
	if err != nil {
		return nil, err
	}
	if next.Refresh == "" || next.RefreshSeconds <= 0 || next.SessionSeconds <= 0 {
		return nil, errors.New("认证中心未返回续期凭据")
	}
	result, err := g.db.Exec("UPDATE mobile_sessions SET refresh=?,expires=? WHERE id=?", sealRefresh(id, next.Refresh), time.Now().Add(time.Duration(min(next.SessionSeconds, next.RefreshSeconds))*time.Second).Unix(), key)
	if err != nil {
		return nil, err
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return nil, err
	}
	return g.establishSession(ctx, next, false, id, envID)
}

var errInvalidRefresh = errors.New("登录授权已过期，请重新登录。")

func (g *gateway) revokeMobile(id string) error {
	if !secretValue.MatchString(id) {
		return nil
	}
	unlock := g.mobileLock(id)
	defer unlock()
	var sealed []byte
	err := g.db.QueryRow("DELETE FROM mobile_sessions WHERE id=? RETURNING refresh", cloudid.Digest(id)).Scan(&sealed)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	token, err := openRefresh(id, sealed)
	if err != nil {
		return err
	}
	form := g.mobileForm()
	form.Set("token", token)
	var out json.RawMessage
	// Local revocation is authoritative for this cookie even during an issuer outage.
	_ = g.authCall(g.ctx, "/oidc/revoke", "", "application/x-www-form-urlencoded", strings.NewReader(form.Encode()), &out)
	return nil
}
func (g *gateway) mobileAuth(w http.ResponseWriter, r *http.Request, id string, s *session) error {
	var status map[string]any
	_, err := g.call(r.Context(), s.node, r.URL.RequestURI(), nil, &status, http.Header{"Cookie": {s.cookie}}, 10*time.Second)
	if err != nil {
		return err
	}
	if status["authenticated"] == true {
		respond(w, 200, status)
		return nil
	}
	restored, err := g.recoverMobile(r.Context(), id, s)
	if err != nil {
		return err
	}
	if restored == nil {
		respond(w, 200, status)
		return nil
	}
	return g.proxy(w, r, restored.node, restored.cookie, restored.ctx)
}
