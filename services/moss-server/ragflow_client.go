package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

//go:embed schema/ragflow-public.pem
var ragPublicKey []byte

type ragConfig struct {
	Enabled                                                                            bool
	BaseURL, AdminURL, InstanceID, AdminEmail, AdminPassword, GatewayToken, UserDomain string
	PasswordLength, RequestTimeoutMs                                                   int
}

func (c *ragConfig) resolve() error {
	for key, target := range map[string]*string{"MOSS_RAGFLOW_ADMIN_PASSWORD": &c.AdminPassword, "MOSS_RAGFLOW_GATEWAY_TOKEN": &c.GatewayToken, "MOSS_RAGFLOW_USER_DOMAIN": &c.UserDomain} {
		if v := os.Getenv(key); v != "" {
			*target = v
		}
	}
	c.BaseURL = strings.TrimRight(c.BaseURL, "/")
	c.AdminURL = strings.TrimRight(c.AdminURL, "/")
	if v, err := strconv.Atoi(os.Getenv("MOSS_RAGFLOW_PASSWORD_LENGTH")); err == nil && v != 0 {
		c.PasswordLength = v
	}
	if c.PasswordLength < 6 || c.PasswordLength > 64 || c.RequestTimeoutMs < 1000 {
		return errors.New("invalid RAGFlow password length or timeout")
	}
	return nil
}
func ragPassword(n int) (string, error) {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
	out := make([]byte, n)
	for i := range out {
		index, err := rand.Int(rand.Reader, big.NewInt(int64(len(alphabet))))
		if err != nil {
			return "", err
		}
		out[i] = alphabet[index.Int64()]
	}
	return string(out), nil
}
func ragEncrypt(value string) (string, error) {
	block, _ := pem.Decode(ragPublicKey)
	key, err := x509.ParsePKIXPublicKey(block.Bytes)
	if err != nil {
		return "", err
	}
	result, err := rsa.EncryptPKCS1v15(rand.Reader, key.(*rsa.PublicKey), []byte(base64.StdEncoding.EncodeToString([]byte(value))))
	return base64.StdEncoding.EncodeToString(result), err
}

type ragResponse struct {
	header http.Header
	status int
	body   settingObject
}

func (c ragConfig) request(ctx context.Context, method, path, auth string, body any) (ragResponse, error) {
	var result ragResponse
	var reader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return result, err
		}
		reader = bytes.NewReader(raw)
	}
	ctx, cancel := context.WithTimeout(ctx, time.Duration(c.RequestTimeoutMs)*time.Millisecond)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, method, c.AdminURL+path, reader)
	if err != nil {
		return result, problem(502, "RAGFlow Admin API request failed: fetch failed")
	}
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if auth != "" {
		req.Header.Set("Authorization", auth)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return result, problem(502, "RAGFlow Admin API request failed: The operation was aborted due to timeout")
		}
		return result, problem(502, "RAGFlow Admin API request failed: fetch failed")
	}
	defer res.Body.Close()
	result.header = res.Header
	result.status = res.StatusCode
	if err = json.NewDecoder(res.Body).Decode(&result.body); err != nil {
		return result, problem(502, fmt.Sprintf("RAGFlow Admin API returned HTTP %d with a non-JSON response", res.StatusCode))
	}
	return result, nil
}
func (r ragResponse) check(fallback string) error {
	if r.status/100 == 2 && asText(r.body["code"]) == "0" {
		return nil
	}
	status := 502
	msg := firstText(r.body["message"], fallback)
	if fallback == "RAGFlow user provisioning failed" && (r.status == 409 || strings.Contains(strings.ToLower(msg), "already") || strings.Contains(strings.ToLower(msg), "exist")) {
		status = 409
	}
	return problem(status, msg)
}
func (c ragConfig) admin(ctx context.Context, method, path string, body any, fallback string) (settingObject, error) {
	if c.AdminURL == "" || c.AdminPassword == "" {
		return nil, problem(503, "RAGFlow adminUrl and adminPassword are required for account management")
	}
	pw, err := ragEncrypt(c.AdminPassword)
	if err != nil {
		return nil, err
	}
	login, err := c.request(ctx, "POST", "/api/v1/admin/login", "", settingObject{"email": c.AdminEmail, "password": pw})
	if err != nil {
		return nil, err
	}
	if err := login.check("RAGFlow admin login failed"); err != nil {
		return nil, err
	}
	auth := strings.TrimSpace(login.header.Get("Authorization"))
	if auth == "" {
		return nil, problem(502, firstText(login.body["message"], "RAGFlow admin login failed"))
	}
	result, err := c.request(ctx, method, "/api/v1/admin/users"+path, auth, body)
	if err != nil {
		return nil, err
	}
	return section(result.body, "data"), result.check(fallback)
}
func (c ragConfig) reachable(ctx context.Context) bool {
	if !c.Enabled || c.BaseURL == "" {
		return false
	}
	ctx, cancel := context.WithTimeout(ctx, time.Duration(min(c.RequestTimeoutMs, 5000))*time.Millisecond)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "GET", c.BaseURL+"/api/v1/system/healthz", nil)
	if err != nil {
		return false
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return false
	}
	defer res.Body.Close()
	return res.StatusCode/100 == 2
}
