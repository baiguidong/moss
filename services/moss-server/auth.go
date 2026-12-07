package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

type accessClaims struct {
	SystemRoles  []string `json:"system_roles"`
	Issuer       string   `json:"iss"`
	Subject      string   `json:"sub"`
	Organization string   `json:"org_id"`
	Role         string   `json:"role"`
	Scopes       []string `json:"scopes"`
	KeyID        string   `json:"key_id"`
	Type         string   `json:"type"`
	Expires      int64    `json:"exp"`
}

func validateToken(token, secret, issuer string, now time.Time) *accessClaims {
	parts := strings.Split(token, ".")
	if len(parts) != 3 || secret == "" {
		return nil
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(parts[0] + "." + parts[1]))
	expected := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(parts[2]), []byte(expected)) {
		return nil
	}
	var header struct {
		Alg string
		Typ string
	}
	decode := func(s string, to any) error {
		raw, err := base64.RawURLEncoding.DecodeString(s)
		if err != nil {
			return err
		}
		return json.Unmarshal(raw, to)
	}
	if decode(parts[0], &header) != nil || header.Alg != "HS256" || header.Typ != "JWT" {
		return nil
	}
	var claims accessClaims
	if decode(parts[1], &claims) != nil || claims.Type != "access" || claims.Issuer != issuer || claims.Subject == "" || claims.Organization == "" || claims.KeyID == "" || claims.Role == "" || claims.Scopes == nil || claims.Expires <= now.Unix() {
		return nil
	}
	return &claims
}

func signingConfig(ctx context.Context, q queryer) (string, string, error) {
	var secret, issuer string
	err := q.QueryRowContext(ctx, "SELECT value, COALESCE((SELECT value FROM server_config WHERE `key`='issuer'), 'moss-server') FROM server_config WHERE `key`='jwt_secret'").Scan(&secret, &issuer)
	if err == nil && secret == "" {
		err = errors.New("missing token signing key")
	}
	return secret, issuer, err
}
func authenticate(ctx context.Context, db *sql.DB, token string) (*accessClaims, error) {
	secret, issuer, err := signingConfig(ctx, db)
	if err != nil {
		return nil, err
	}
	claims := validateToken(token, secret, issuer, time.Now())
	if claims == nil {
		return nil, nil
	}
	var status string
	err = db.QueryRowContext(ctx, "SELECT status FROM users WHERE id=? AND org_id=? AND deleted_at IS NULL", claims.Subject, claims.Organization).Scan(&status)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if status != "active" {
		return nil, nil
	}
	return claims, nil
}
