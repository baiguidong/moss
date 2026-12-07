package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"golang.org/x/crypto/scrypt"
)

type sessionOptions struct{ TokenTtlSec, RefreshTokenIdleTtlSec, SessionMaxTtlSec int64 }

type apiError struct {
	status  int
	message string
	noStore bool
}

func (e *apiError) Error() string { return e.message }

var invalidGrant = &apiError{400, "invalid_grant", true}
var refreshPattern = regexp.MustCompile("^[A-Za-z0-9_-]{43}$")

type sessionResult struct {
	AccessToken      string       `json:"access_token"`
	TokenType        string       `json:"token_type"`
	ExpiresIn        int64        `json:"expires_in"`
	User             user         `json:"user"`
	Organization     organization `json:"organization"`
	Scopes           []string     `json:"scopes"`
	RefreshToken     string       `json:"refresh_token"`
	RefreshExpiresIn int64        `json:"refresh_token_expires_in"`
	SessionExpiresIn int64        `json:"session_expires_in"`
}

func passwordMatches(password, record string) bool {
	p := strings.Split(record, "$")
	if len(p) != 3 || p[0] != "scrypt" || p[1] == "" || len(p[2]) != 128 {
		return false
	}
	expected, err := hex.DecodeString(p[2])
	if err != nil {
		return false
	}
	got, err := scrypt.Key([]byte(password), []byte(p[1]), 16384, 8, 1, 64)
	return err == nil && hmac.Equal(got, expected)
}

func passwordIdentity(ctx context.Context, tx *sql.Tx, body map[string]json.RawMessage, now int64) (string, string, error) {
	name := strings.TrimSpace(stringField(body, "username"))
	email := strings.ToLower(strings.TrimSpace(stringField(body, "email")))
	password := stringField(body, "password")
	if name == "" && email == "" || password == "" {
		return "", "", &apiError{400, "Missing username/email or password", false}
	}
	field, value := "name", name
	if name == "" {
		field, value = "email", email
	}
	rows, err := tx.QueryContext(ctx, "SELECT id, org_id, status, password_hash FROM users WHERE "+field+"=? AND deleted_at IS NULL LIMIT 2", value)
	if err != nil {
		return "", "", err
	}
	defer rows.Close()
	var id, orgID, status string
	var record *string
	count := 0
	for rows.Next() {
		if err := rows.Scan(&id, &orgID, &status, &record); err != nil {
			return "", "", err
		}
		count++
	}
	if err := rows.Err(); err != nil {
		return "", "", err
	}
	if count > 1 {
		return "", "", &apiError{409, "Username is not unique; contact admin to resolve the conflict", false}
	}
	if count != 1 || status != "active" || record == nil || !passwordMatches(password, *record) {
		return "", "", &apiError{401, "Invalid username/email or password", false}
	}
	_, err = tx.ExecContext(ctx, "UPDATE users SET last_login_at=? WHERE id=?", now, id)
	return id, orgID, err
}

func tokenHash(token string) string {
	hash := sha256.Sum256([]byte(token))
	return hex.EncodeToString(hash[:])
}

func issueSession(ctx context.Context, tx *sql.Tx, config sessionOptions, u user, org organization, client, sessionID string, absolute, now int64) (sessionResult, error) {
	var result sessionResult
	secret, issuer, err := signingConfig(ctx, tx)
	if err != nil {
		return result, err
	}
	ttl := min(config.TokenTtlSec, absolute/1000-now/1000)
	systemRoles := []string{}
	for _, role := range u.Roles {
		if role.SystemKey != nil {
			systemRoles = append(systemRoles, *role.SystemKey)
		}
	}
	claims := map[string]any{"iss": issuer, "sub": u.ID, "org_id": u.OrgID, "role": u.Role, "role_ids": u.RoleIDs, "system_roles": systemRoles, "scopes": u.Scopes, "key_id": "password-login", "type": "access", "exp": now/1000 + ttl, "iat": now / 1000}
	payload, err := json.Marshal(claims)
	if err != nil {
		return result, err
	}
	enc := base64.RawURLEncoding
	input := enc.EncodeToString([]byte(`{"alg":"HS256","typ":"JWT"}`)) + "." + enc.EncodeToString(payload)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(input))
	raw := make([]byte, 32)
	rand.Read(raw)
	refresh := enc.EncodeToString(raw)
	idle := min(absolute, now+config.RefreshTokenIdleTtlSec*1000)
	_, err = tx.ExecContext(ctx, `INSERT INTO oauth_refresh_tokens (token_hash,session_id,client_id,user_id,org_id,password_updated_at,idle_expires_at,absolute_expires_at,consumed_at,revoked) VALUES (?,?,?,?,?,?,?,?,NULL,0)`, tokenHash(refresh), sessionID, client, u.ID, u.OrgID, u.PasswordUpdatedAt, idle, absolute)
	if err != nil {
		return result, err
	}
	return sessionResult{AccessToken: input + "." + enc.EncodeToString(mac.Sum(nil)), TokenType: "Bearer", ExpiresIn: ttl, User: u, Organization: org, Scopes: u.Scopes, RefreshToken: refresh, RefreshExpiresIn: (idle - now) / 1000, SessionExpiresIn: (absolute - now) / 1000}, nil
}

func passwordLogin(ctx context.Context, tx *sql.Tx, options sessionOptions, fields map[string]json.RawMessage, now int64) (sessionResult, error) {
	var empty sessionResult
	id, orgID, err := passwordIdentity(ctx, tx, fields, now)
	if err != nil {
		return empty, err
	}
	u, org, err := identity(ctx, tx, id, orgID)
	if err != nil {
		return empty, err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM oauth_refresh_tokens WHERE absolute_expires_at<=?", now); err != nil {
		return empty, err
	}
	return issueSession(ctx, tx, options, u, org, "moss-admin", uuid.NewString(), now+options.SessionMaxTtlSec*1000, now)
}

func rotateSession(ctx context.Context, tx *sql.Tx, options sessionOptions, token, client string, now int64) (sessionResult, error) {
	var empty sessionResult
	if !refreshPattern.MatchString(token) {
		return empty, invalidGrant
	}
	var session, id, orgID string
	var idle, absolute int64
	var consumed, updated *int64
	var revoked bool
	hash := tokenHash(token)
	err := tx.QueryRowContext(ctx, `SELECT session_id,user_id,org_id,idle_expires_at,absolute_expires_at,consumed_at,revoked,password_updated_at FROM oauth_refresh_tokens WHERE token_hash=? AND client_id=?`, hash, client).Scan(&session, &id, &orgID, &idle, &absolute, &consumed, &revoked, &updated)
	if errors.Is(err, sql.ErrNoRows) {
		return empty, invalidGrant
	}
	if err != nil {
		return empty, err
	}
	u, org, err := identity(ctx, tx, id, orgID)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return empty, err
	}
	validPasswordTime := updated == nil && u.PasswordUpdatedAt == nil || updated != nil && u.PasswordUpdatedAt != nil && *updated == *u.PasswordUpdatedAt
	if revoked || consumed != nil || idle <= now || absolute <= now || u.Status != "active" || !validPasswordTime {
		if _, err := tx.ExecContext(ctx, "UPDATE oauth_refresh_tokens SET revoked=1 WHERE session_id=?", session); err != nil {
			return empty, err
		}
		return empty, invalidGrant
	}
	if _, err := tx.ExecContext(ctx, "UPDATE oauth_refresh_tokens SET consumed_at=? WHERE token_hash=?", now, hash); err != nil {
		return empty, err
	}
	return issueSession(ctx, tx, options, u, org, client, session, absolute, now)
}

func sessionHandler(db *sql.DB, c config, desktop bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		fields, err := readObject(w, r)
		if err != nil {
			sendError(w, err)
			return
		}
		grant := "password"
		if raw := fields["grant_type"]; len(raw) > 0 && raw[0] == '"' {
			grant = strings.TrimSpace(stringField(fields, "grant_type"))
		}
		client := "moss-admin"
		if desktop {
			client = c.OIDC.DesktopClientID
			grant = "refresh_token"
		}
		tx, err := beginWrite(r.Context(), db, c.Database.Driver)
		if err != nil {
			sendError(w, err)
			return
		}
		defer tx.Rollback()
		var result sessionResult
		switch grant {
		case "password":
			result, err = passwordLogin(r.Context(), tx, c.Auth, fields, time.Now().UnixMilli())
		case "refresh_token":
			result, err = rotateSession(r.Context(), tx, c.Auth, stringField(fields, "refresh_token"), client, time.Now().UnixMilli())
		default:
			err = &apiError{400, fmt.Sprintf("Unsupported grant_type: %s", grant), false}
		}
		if err != nil && !errors.Is(err, invalidGrant) {
			sendError(w, err)
			return
		}
		// Reuse of a consumed token revokes its entire family even on a 400 response.
		if commitErr := tx.Commit(); commitErr != nil {
			sendError(w, commitErr)
			return
		}
		if err != nil {
			sendError(w, err)
			return
		}
		noStore(w)
		writeJSON(w, 200, result)
	}
}
