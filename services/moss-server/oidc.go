package main

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"
)

type oidcConfig struct {
	Enabled                                                                                   bool
	Issuer, DesktopClientID, WebClientID, WebClientSecret, NewAPIClientID, NewAPIClientSecret string
	TrustedRedirectURIs                                                                       []string
	WebCallbacks                                                                              []string `json:"-"`
}

func (o *oidcConfig) resolve(c config) {
	for key, field := range map[string]*string{
		"MOSS_OIDC_ISSUER": &o.Issuer, "MOSS_OIDC_DESKTOP_CLIENT_ID": &o.DesktopClientID, "MOSS_OIDC_WEB_CLIENT_ID": &o.WebClientID, "MOSS_OIDC_WEB_CLIENT_SECRET": &o.WebClientSecret, "MOSS_OIDC_NEW_API_CLIENT_ID": &o.NewAPIClientID, "MOSS_OIDC_NEW_API_CLIENT_SECRET": &o.NewAPIClientSecret,
	} {
		if value := os.Getenv(key); value != "" {
			*field = value
		}
	}
	if o.Issuer == "" {
		o.Issuer = c.Server.PublicURL
	}
	if o.Issuer == "" {
		o.Issuer = "http://localhost:" + strconv.Itoa(c.Server.Port)
	}
	o.Issuer = strings.TrimRight(o.Issuer, "/")
	if v := os.Getenv("MOSS_OIDC_ENABLED"); v == "0" || v == "false" {
		o.Enabled = false
	}
	split := func(raw string) []string {
		var values []string
		for _, v := range strings.Split(raw, ",") {
			if v = strings.TrimSpace(v); v != "" {
				values = append(values, v)
			}
		}
		return values
	}
	if v := os.Getenv("MOSS_OIDC_TRUSTED_REDIRECT_URIS"); v != "" {
		o.TrustedRedirectURIs = split(v)
	}
	o.WebCallbacks = split(os.Getenv("MOSS_OAUTH_WEB_CALLBACKS"))
}

type oidcProvider struct {
	oauthService
	key *rsa.PrivateKey
	kid string
}

func (p oidcProvider) discovery(w http.ResponseWriter, r *http.Request) {
	cfg := p.c.OIDC
	base := cfg.Issuer
	noStore(w)
	writeJSON(w, 200, map[string]any{
		"issuer": base, "authorization_endpoint": base + "/oidc/authorize", "token_endpoint": base + "/oidc/token", "revocation_endpoint": base + "/oidc/revoke", "userinfo_endpoint": base + "/oidc/userinfo", "jwks_uri": base + "/oidc/jwks.json",
		"response_types_supported": []string{"code"}, "grant_types_supported": []string{"authorization_code", "refresh_token"}, "subject_types_supported": []string{"public"}, "id_token_signing_alg_values_supported": []string{"RS256"}, "scopes_supported": []string{"openid", "profile", "email"}, "token_endpoint_auth_methods_supported": []string{"client_secret_post", "none"}, "claims_supported": []string{"iss", "sub", "aud", "exp", "iat", "name", "email", "preferred_username"}, "desktop_client_id": cfg.DesktopClientID, "web_client_id": cfg.WebClientID})
}
func (p oidcProvider) jwks(w http.ResponseWriter, r *http.Request) {
	enc := base64.RawURLEncoding
	key := map[string]string{"kty": "RSA", "kid": p.kid, "alg": "RS256", "use": "sig", "n": enc.EncodeToString(p.key.N.Bytes()), "e": enc.EncodeToString(big.NewInt(int64(p.key.E)).Bytes())}
	noStore(w)
	writeJSON(w, 200, map[string]any{"keys": []map[string]string{key}})
}

type oidcClient struct {
	id, secret      string
	desktop, noPKCE bool
}

func (p oidcProvider) client(id string) (oidcClient, error) {
	cfg := p.c.OIDC
	switch id {
	case cfg.NewAPIClientID:
		return oidcClient{id: id, secret: cfg.NewAPIClientSecret, noPKCE: true}, nil
	case cfg.DesktopClientID:
		return oidcClient{id: id, desktop: true}, nil
	case cfg.WebClientID:
		return oidcClient{id: id, secret: cfg.WebClientSecret}, nil
	}
	return oidcClient{}, oauthErr(400, "Unknown client_id")
}
func (p oidcProvider) callback(client oidcClient, raw string) (string, error) {
	list := p.c.OIDC.TrustedRedirectURIs
	if client.desktop {
		list = nil
	}
	uri, err := validCallback(raw, list)
	if err != nil {
		return "", err
	}
	if client.desktop || slices.Contains(list, uri) {
		return uri, nil
	}
	return "", oauthErr(400, "redirect_uri is not registered")
}
func (p oidcProvider) authorizeOIDC(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	client, err := p.client(q.Get("client_id"))
	if err != nil {
		sendError(w, err)
		return
	}
	uri, err := p.callback(client, q.Get("redirect_uri"))
	if err != nil {
		sendError(w, err)
		return
	}
	if q.Get("response_type") != "code" {
		sendError(w, oauthErr(400, "response_type must be code"))
		return
	}
	if !slices.Contains(strings.Fields(q.Get("scope")), "openid") {
		sendError(w, oauthErr(400, "scope must include openid"))
		return
	}
	if !statePattern.MatchString(q.Get("state")) {
		sendError(w, oauthErr(400, "Invalid state"))
		return
	}
	method := q.Get("code_challenge_method")
	if method == "" {
		method = "S256"
	}
	challenge := q.Get("code_challenge")
	if challenge == "" {
		challenge = randomURL(32)
	}
	out, err := p.start(r.Context(), uri, q.Get("state"), challenge, method)
	if err != nil {
		sendError(w, err)
		return
	}
	issuer, err := url.Parse(p.c.OIDC.Issuer)
	if err != nil {
		sendError(w, err)
		return
	}
	oauthRedirect(w, issuer.ResolveReference(&url.URL{Path: out["authorization_url"].(string)}).String())
}
func (p oidcProvider) token(w http.ResponseWriter, r *http.Request) {
	f, err := readForm(w, r, 32768)
	if err != nil {
		sendError(w, err)
		return
	}
	id, secret := f.Get("client_id"), f.Get("client_secret")
	if basicID, basicSecret, ok := r.BasicAuth(); ok {
		if id == "" {
			id = basicID
		}
		secret = basicSecret
	} else if id == "" {
		sendError(w, oauthErr(401, "Client authentication required"))
		return
	}
	client, err := p.client(id)
	if err != nil {
		sendError(w, err)
		return
	}
	if client.secret != "" && subtle.ConstantTimeCompare([]byte(client.secret), []byte(secret)) != 1 {
		sendError(w, oauthErr(401, "Invalid client_secret"))
		return
	}
	if r.URL.Path == "/oidc/revoke" {
		if err := p.revoke(r.Context(), f.Get("token"), client.id); err != nil {
			sendError(w, err)
			return
		}
		noStore(w)
		writeJSON(w, 200, map[string]any{})
		return
	}
	var result sessionResult
	switch f.Get("grant_type") {
	case "refresh_token":
		tx, e := beginWrite(r.Context(), p.db, p.c.Database.Driver)
		if e != nil {
			sendError(w, e)
			return
		}
		defer tx.Rollback()
		result, err = rotateSession(r.Context(), tx, p.c.Auth, f.Get("refresh_token"), client.id, time.Now().UnixMilli())
		if err == nil || errors.Is(err, invalidGrant) {
			if e := tx.Commit(); e != nil {
				err = e
			}
		}
	case "authorization_code":
		if !refreshPattern.MatchString(f.Get("code")) {
			err = oauthErr(400, "Invalid code")
			break
		}
		var uri string
		uri, err = p.callback(client, f.Get("redirect_uri"))
		if err == nil {
			result, err = p.exchange(r.Context(), client.id, f.Get("code"), uri, f.Get("code_verifier"), client.noPKCE)
		}
	default:
		err = oauthErr(400, "unsupported_grant_type")
	}
	if err != nil {
		sendError(w, err)
		return
	}
	u := result.User
	now := time.Now().Unix()
	claims := map[string]any{"iss": p.c.OIDC.Issuer, "sub": u.OrgID + ":" + u.ID, "aud": client.id, "iat": now, "exp": now + result.ExpiresIn, "name": u.Name, "preferred_username": u.Name}
	if u.Email != nil {
		claims["email"] = *u.Email
		claims["email_verified"] = true
	}
	payload, err := json.Marshal(claims)
	if err != nil {
		sendError(w, err)
		return
	}
	header, _ := json.Marshal(map[string]string{"typ": "JWT", "alg": "RS256", "kid": p.kid})
	enc := base64.RawURLEncoding
	input := enc.EncodeToString(header) + "." + enc.EncodeToString(payload)
	digest := sha256.Sum256([]byte(input))
	signature, err := rsa.SignPKCS1v15(rand.Reader, p.key, crypto.SHA256, digest[:])
	if err != nil {
		sendError(w, err)
		return
	}
	noStore(w)
	writeJSON(w, 200, map[string]any{"access_token": result.AccessToken, "token_type": "Bearer", "expires_in": result.ExpiresIn, "id_token": input + "." + enc.EncodeToString(signature), "scope": "openid profile email", "refresh_token": result.RefreshToken, "refresh_token_expires_in": result.RefreshExpiresIn, "session_expires_in": result.SessionExpiresIn})
}
func (o oauthService) whoami(w http.ResponseWriter, r *http.Request) {
	oidc := r.URL.Path == "/oidc/userinfo"
	if oidc {
		noStore(w)
	}
	token := bearer(r)
	if token == "" {
		sendError(w, &apiError{401, "Missing bearer token", oidc})
		return
	}
	claims, err := authenticate(r.Context(), o.db, token)
	if err != nil {
		sendError(w, err)
		return
	}
	if claims == nil {
		sendError(w, &apiError{401, "Invalid access token", oidc})
		return
	}
	u, org, err := identity(r.Context(), o.db, claims.Subject, claims.Organization)
	if err != nil {
		sendError(w, err)
		return
	}
	if oidc {
		email := u.ID + "@users.internal.moss"
		if u.Email != nil {
			email = *u.Email
		}
		writeJSON(w, 200, map[string]any{"sub": u.OrgID + ":" + u.ID, "name": u.Name, "preferred_username": u.Name, "email": email, "email_verified": u.Email != nil, "org_id": u.OrgID, "role": claims.Role})
		return
	}
	writeJSON(w, 200, map[string]any{"user": u, "organization": org, "scopes": claims.Scopes, "role": claims.Role, "key_id": claims.KeyID})
}
func registerOAuth(mux *http.ServeMux, db *sql.DB, c config) error {
	o := oauthService{db, c}
	mux.HandleFunc("GET /api/v1/auth/me", o.whoami)
	for _, path := range []string{"start", "cancel", "exchange", "revoke"} {
		mux.HandleFunc("POST /api/v1/auth/oauth/"+path, o.legacy)
	}
	mux.HandleFunc("GET /api/v1/auth/oauth/authorize", o.show)
	mux.HandleFunc("GET /api/v1/auth/oauth/authorize/{transaction}", o.show)
	mux.HandleFunc("POST /api/v1/auth/oauth/authorize", o.authorize)
	if !c.OIDC.Enabled {
		return nil
	}
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return err
	}
	p := oidcProvider{o, key, randomURL(12)}
	mux.HandleFunc("GET /.well-known/openid-configuration", p.discovery)
	mux.HandleFunc("GET /oidc/jwks.json", p.jwks)
	mux.HandleFunc("GET /oidc/authorize", p.authorizeOIDC)
	mux.HandleFunc("POST /oidc/token", p.token)
	mux.HandleFunc("POST /oidc/revoke", p.token)
	mux.HandleFunc("GET /oidc/userinfo", o.whoami)
	mux.HandleFunc("POST /oidc/userinfo", o.whoami)
	return nil
}
