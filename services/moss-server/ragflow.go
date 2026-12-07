package main

import (
	"context"
	"crypto/subtle"
	"database/sql"
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

// Keep account creation and rotation ordered, including updates to the remote account.
var ragAccountLocks [64]sync.Mutex
var ragLocalPart = regexp.MustCompile("[^a-z0-9._-]+")
var ragDomain = regexp.MustCompile("^[a-z0-9.-]+\\.[a-z0-9-]{2,}$")

type ragAccount struct {
	id, name   string
	upstreamID *string
	updated    int64
	secrets    map[string]string
}

func (s control) ragAccount(ctx context.Context, org, userID string) (ragAccount, error) {
	var a ragAccount
	err := s.db.QueryRowContext(ctx, "SELECT id,ragflow_username,ragflow_user_id,updated_at FROM ragflow_bindings WHERE org_id=? AND user_id=? AND instance_id=?", org, userID, s.c.Ragflow.InstanceID).Scan(&a.id, &a.name, &a.upstreamID, &a.updated)
	if errors.Is(err, sql.ErrNoRows) {
		return a, nil
	}
	if err == nil {
		a.secrets, err = s.newAPI.store.Get("ragflow-bindings", a.id)
	}
	return a, err
}
func ragNullable(value string) any {
	if value == "" {
		return nil
	}
	return value
}
func (a ragAccount) ready() bool {
	return a.id != "" && strings.TrimSpace(a.secrets["apiKey"]) != "" && a.secrets["password"] != ""
}
func (a ragAccount) status(c ragConfig, userID string) settingObject {
	var updated any
	if a.id != "" {
		updated = a.updated
	}
	return settingObject{"enabled": c.Enabled, "instance_id": c.InstanceID, "user_id": userID, "provisioned": a.ready(), "ragflow_username": ragNullable(a.name), "ragflow_user_id": a.upstreamID, "password_ready": a.ready(), "api_key_ready": a.ready(), "updated_at": updated}
}
func (s control) ragAudit(ctx context.Context, a *accessClaims, target, action string) error {
	_, err := s.db.ExecContext(ctx, "INSERT INTO ragflow_audit_events(id,org_id,actor_user_id,target_user_id,action,created_at) VALUES(?,?,?,?,?,?)", uuid.NewString(), a.Organization, a.Subject, target, action, time.Now().UnixMilli())
	return err
}
func (c ragConfig) ragKey(ctx context.Context, path string) (string, *string, error) {
	data, err := c.admin(ctx, "POST", path+"/keys", nil, "RAGFlow API key generation failed")
	if err != nil {
		return "", nil, err
	}
	key := settingString(data["token"])
	if key == "" {
		return "", nil, problem(502, "RAGFlow API key generation failed")
	}
	tenant, ok := data["tenant_id"].(string)
	if ok {
		return key, &tenant, nil
	}
	return key, nil, nil
}
func (s control) createRagAccount(ctx context.Context, org, id string) (a ragAccount, err error) {
	c := s.c.Ragflow
	domain := strings.ToLower(strings.TrimSpace(c.UserDomain))
	if !ragDomain.MatchString(domain) {
		return a, problem(500, "Invalid RAGFlow user domain")
	}
	var name, email string
	err = s.db.QueryRowContext(ctx, "SELECT name,COALESCE(email,'') FROM users WHERE org_id=? AND id=?", org, id).Scan(&name, &email)
	if errors.Is(err, sql.ErrNoRows) {
		return a, problem(404, "Unknown user_id")
	}
	if err != nil {
		return a, err
	}
	local := ""
	for _, v := range []string{name, strings.SplitN(email, "@", 2)[0], "user-" + id[:min(8, len(id))]} {
		local = strings.Trim(ragLocalPart.ReplaceAllString(strings.ToLower(v), "-"), "-_.")
		if local != "" {
			local = local[:min(48, len(local))]
			break
		}
	}
	pw, err := ragPassword(c.PasswordLength)
	if err != nil {
		return a, err
	}
	a.name = local + "@" + domain
	for attempt := 0; ; attempt++ {
		encrypted, e := ragEncrypt(pw)
		if e != nil {
			return a, e
		}
		data, e := c.admin(ctx, "POST", "", settingObject{"username": a.name, "password": encrypted, "role": "user"}, "RAGFlow user provisioning failed")
		if e == nil {
			if v, ok := data["id"].(string); ok {
				a.upstreamID = &v
			}
			break
		}
		var ae *apiError
		if attempt != 0 || !errors.As(e, &ae) || ae.status != 409 {
			return a, e
		}
		a.name = local + "." + tokenHash(org + ":" + id)[:8] + "@" + domain
	}
	path := "/" + url.PathEscape(a.name)
	defer func() {
		if err != nil {
			cleanup := context.WithoutCancel(ctx)
			if _, e := c.admin(cleanup, "PUT", path+"/activate", settingObject{"activate_status": "off"}, "RAGFlow user deactivation failed"); e == nil {
				_, _ = c.admin(cleanup, "DELETE", path, nil, "RAGFlow user cleanup failed")
			}
		}
	}()
	key, tenant, err := c.ragKey(ctx, path)
	if err != nil {
		return a, err
	}
	if tenant != nil && *tenant != "" {
		a.upstreamID = tenant
	}
	a.id = uuid.NewString()
	a.updated = time.Now().UnixMilli()
	a.secrets = map[string]string{"password": pw, "apiKey": key}
	if err = s.newAPI.store.Update("ragflow-bindings", a.id, func(map[string]string) map[string]string { return a.secrets }); err != nil {
		return a, err
	}
	_, err = s.db.ExecContext(ctx, "INSERT INTO ragflow_bindings(id,org_id,user_id,instance_id,ragflow_username,ragflow_user_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)", a.id, org, id, c.InstanceID, a.name, a.upstreamID, a.updated, a.updated)
	if err != nil {
		_ = s.newAPI.store.Update("ragflow-bindings", a.id, func(map[string]string) map[string]string { return nil })
		return a, err
	}
	_ = s.ragAudit(ctx, &accessClaims{Organization: org, Subject: id}, id, "ragflow.account.provision")
	return a, nil
}
func (s control) ragRoute(w http.ResponseWriter, r *http.Request, actor *accessClaims) error {
	ctx := r.Context()
	c := s.c.Ragflow
	id := r.PathValue("id")
	if r.URL.Path == "/api/v1/integrations/ragflow/status" {
		writeJSON(w, 200, settingObject{"enabled": c.Enabled, "instance_id": c.InstanceID, "base_url": ragNullable(c.BaseURL), "admin_url": ragNullable(c.AdminURL), "user_domain": c.UserDomain, "reachable": c.reachable(ctx)})
		return nil
	}
	resolve := r.URL.Path == "/api/v1/integrations/ragflow/resolve"
	action := r.PathValue("action")
	permission := "readonly"
	scopes := []string{"read"}
	if resolve {
		token := strings.TrimSpace(r.Header.Get("x-moss-rag-gateway-token"))
		if c.GatewayToken == "" || subtle.ConstantTimeCompare([]byte(token), []byte(c.GatewayToken)) != 1 {
			return problem(403, "Invalid Moss RAG gateway token")
		}
		if hasScope(actor.Scopes, "ragflow:manage") {
			permission = "manager"
			scopes = []string{"read", "write", "agent", "admin"}
		} else if !hasScope(actor.Scopes, "ragflow:read") {
			return problem(403, "Knowledge base permission is required")
		}
		id = actor.Subject
	} else {
		if _, err := s.managedUser(ctx, actor, id); err != nil {
			return err
		}
		if action != "" && action != "provision" && !hasScope(actor.Scopes, "ragflow:credentials") {
			return problem(403, "Missing scope: ragflow:credentials")
		}
	}
	lock := &ragAccountLocks[tokenHash(actor.Organization + ":" + id)[0]%64]
	lock.Lock()
	defer lock.Unlock()
	account, err := s.ragAccount(ctx, actor.Organization, id)
	if err != nil {
		return err
	}
	if !resolve && action == "" {
		writeJSON(w, 200, account.status(c, id))
		return nil
	}
	if !c.Enabled {
		return problem(503, "RAGFlow integration is disabled")
	}
	if account.id == "" {
		account, err = s.createRagAccount(ctx, actor.Organization, id)
		if err != nil {
			return err
		}
	}
	if !account.ready() {
		return problem(409, "RAGFlow binding is incomplete; clear the development data and provision again")
	}
	if resolve {
		noStore(w)
		writeJSON(w, 200, settingObject{"instance_id": c.InstanceID, "user_id": id, "ragflow_user_id": account.upstreamID, "ragflow_username": account.name, "ragflow_api_key": account.secrets["apiKey"], "permission": permission, "scopes": scopes})
		return nil
	}
	path := "/" + url.PathEscape(account.name)
	op := ""
	result := settingObject{"username": account.name}
	switch action {
	case "provision":
		op = "ragflow.account.ensure"
		result = account.status(c, id)
	case "credentials":
		op = "ragflow.credentials.reveal"
		result["api_key"] = account.secrets["apiKey"]
		result["password"] = account.secrets["password"]
	case "password":
		op = "ragflow.password.rotate"
		pw, e := ragPassword(c.PasswordLength)
		if e != nil {
			return e
		}
		encrypted, e := ragEncrypt(pw)
		if e != nil {
			return e
		}
		_, e = c.admin(ctx, "PUT", path+"/password", settingObject{"new_password": encrypted}, "RAGFlow password update failed")
		if e != nil {
			return e
		}
		if e = s.newAPI.store.Update("ragflow-bindings", account.id, func(old map[string]string) map[string]string { old["password"] = pw; return old }); e != nil {
			return e
		}
		result["password"] = pw
	case "api-key":
		op = "ragflow.api-key.rotate"
		key, _, e := c.ragKey(ctx, path)
		if e != nil {
			return e
		}
		if e = s.newAPI.store.Update("ragflow-bindings", account.id, func(old map[string]string) map[string]string { old["apiKey"] = key; return old }); e != nil {
			return e
		}
		_, e = c.admin(ctx, "DELETE", path+"/keys/"+url.PathEscape(account.secrets["apiKey"]), nil, "RAGFlow API key revocation failed")
		if e != nil {
			return e
		}
		result["api_key"] = key
	default:
		return problem(404, "Not found")
	}
	if err := s.ragAudit(ctx, actor, id, op); err != nil {
		return err
	}
	if action != "provision" {
		noStore(w)
	}
	writeJSON(w, 200, result)
	return nil
}
