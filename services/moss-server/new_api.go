package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/text/unicode/norm"
	"moss/server/credentials"
)

type newAPIConfig struct {
	Enabled                                                                     bool
	BaseURL, PublicBaseURL, APIKey, CatalogAPIKey, AdminUsername, AdminPassword string
	InitialQuota                                                                float64
	RequestTimeoutMs                                                            int
}

func (c *newAPIConfig) resolve() {
	env := os.Getenv("MOSS_NEW_API_ENABLED")
	c.Enabled = c.Enabled || env == "1" || env == "true"
	for key, p := range map[string]*string{"MOSS_NEW_API_BASE_URL": &c.BaseURL, "MOSS_NEW_API_PUBLIC_BASE_URL": &c.PublicBaseURL, "MOSS_NEW_API_API_KEY": &c.APIKey, "MOSS_NEW_API_CATALOG_API_KEY": &c.CatalogAPIKey, "NEW_API_ADMIN_USERNAME": &c.AdminUsername, "NEW_API_ADMIN_PASSWORD": &c.AdminPassword} {
		if v := os.Getenv(key); v != "" {
			*p = v
		}
	}
	c.BaseURL = strings.TrimRight(c.BaseURL, "/")
	c.PublicBaseURL = strings.TrimRight(c.PublicBaseURL, "/")
	if v, ok := os.LookupEnv("MOSS_NEW_API_INITIAL_QUOTA"); ok {
		c.InitialQuota, _ = strconv.ParseFloat(v, 64)
	}
}
func (c newAPIConfig) enabled() bool { return c.Enabled && c.BaseURL != "" && c.APIKey != "" }

type newAPI struct {
	c          newAPIConfig
	store      credentials.Store
	mu         sync.Mutex
	adminToken string
	expiry     time.Time
	accounts   sync.Map
}
type gatewayJSON map[string]any

func obj(value any) gatewayJSON { m, _ := value.(map[string]any); return m }
func asText(value any) string {
	switch v := value.(type) {
	case string:
		return v
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64)
	}
	return ""
}
func firstText(values ...any) string {
	for _, v := range values {
		if s := asText(v); s != "" {
			return s
		}
	}
	return ""
}

func (g *newAPI) request(ctx context.Context, method, path, key string, payload gatewayJSON) (gatewayJSON, error) {
	var body io.Reader
	if payload != nil {
		data, err := json.Marshal(payload)
		if err != nil {
			return nil, err
		}
		body = bytes.NewReader(data)
	}
	ctx, cancel := context.WithTimeout(ctx, time.Duration(g.c.RequestTimeoutMs)*time.Millisecond)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, method, g.c.BaseURL+path, body)
	if err != nil {
		return nil, err
	}
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		return nil, err
	}
	var data gatewayJSON
	if len(raw) > 0 && json.Unmarshal(raw, &data) != nil {
		data = gatewayJSON{"raw": string(raw)}
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 || data["success"] == false {
		return nil, problem(res.StatusCode, firstText(data["message"], obj(data["error"])["message"], data["detail"], string(raw), http.StatusText(res.StatusCode)))
	}
	return data, nil
}

func (g *newAPI) adminKey(ctx context.Context, expired string) (string, error) {
	if g.c.AdminUsername == "" || g.c.AdminPassword == "" {
		return g.c.APIKey, nil
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.adminToken != "" && g.adminToken != expired && time.Now().Add(30*time.Second).Before(g.expiry) {
		return g.adminToken, nil
	}
	res, err := g.request(ctx, "POST", "/api/user/login", "", gatewayJSON{"username": g.c.AdminUsername, "password": g.c.AdminPassword})
	if err != nil {
		return "", err
	}
	data := obj(res["data"])
	key := strings.TrimSpace(firstText(data["access_token"], res["access_token"]))
	if key == "" {
		return "", problem(502, "New API administrator login did not return an access token")
	}
	ttl, err := strconv.Atoi(firstText(data["expires_in"], res["expires_in"]))
	if err != nil || ttl == 0 {
		ttl = 3600
	}
	g.adminToken = key
	g.expiry = time.Now().Add(time.Duration(max(ttl, 60)) * time.Second)
	return key, nil
}
func (g *newAPI) admin(ctx context.Context, method, path string, body gatewayJSON) (gatewayJSON, error) {
	key, err := g.adminKey(ctx, "")
	if err != nil {
		return nil, err
	}
	res, err := g.request(ctx, method, path, key, body)
	var api *apiError
	if errors.As(err, &api) && api.status == 401 && g.c.AdminUsername != "" && g.c.AdminPassword != "" {
		key, err = g.adminKey(ctx, key)
		if err != nil {
			return nil, err
		}
		return g.request(ctx, method, path, key, body)
	}
	return res, err
}

var invalidNewAPIName = regexp.MustCompile(`[^\p{L}\p{N}_.-]+`)

func (g *newAPI) username(ctx context.Context, name, key string) (string, error) {
	chars := []rune(strings.Trim(invalidNewAPIName.ReplaceAllString(norm.NFKC.String(name), "_"), "_"))
	digest := tokenHash(key)
	if len(chars) == 0 {
		return "moss_" + digest[:14], nil
	}
	fallback := "moss_" + string(chars[:min(len(chars), 6)]) + "_" + digest[:8]
	if len(chars) > 15 {
		return fallback, nil
	}
	username := "moss_" + string(chars)
	for page := 1; ; page++ {
		res, err := g.admin(ctx, "GET", fmt.Sprintf("/api/user/search?keyword=%s&p=%d&page_size=100", url.QueryEscape(username), page), nil)
		if err != nil {
			return "", err
		}
		data := obj(res["data"])
		items, _ := data["items"].([]any)
		for _, item := range items {
			if strings.EqualFold(asText(obj(item)["username"]), username) {
				return fallback, nil
			}
		}
		total, _ := strconv.Atoi(asText(data["total"]))
		size, _ := strconv.Atoi(asText(data["page_size"]))
		if size <= 0 {
			size = len(items)
		}
		if len(items) == 0 || page*size >= total {
			return username, nil
		}
	}
}

type accountLoad struct {
	done   chan struct{}
	values map[string]string
	err    error
}

func (g *newAPI) account(ctx context.Context, q queryer, a *accessClaims) (map[string]string, error) {
	key := a.Organization + ":" + a.Subject
	work := &accountLoad{done: make(chan struct{})}
	if existing, ok := g.accounts.LoadOrStore(key, work); ok {
		other := existing.(*accountLoad)
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-other.done:
			return other.values, other.err
		}
	}
	defer g.accounts.Delete(key)
	defer close(work.done)
	work.values, work.err = g.store.Get("new-api-user", key)
	if work.err != nil {
		return nil, work.err
	}
	for _, field := range []string{"userId", "username", "password", "apiKey", "tokenId"} {
		if work.values[field] == "" {
			work.values, work.err = g.createAccount(ctx, q, a, key)
			break
		}
	}
	return work.values, work.err
}

func (g *newAPI) createAccount(ctx context.Context, q queryer, a *accessClaims, key string) (map[string]string, error) {
	u, _, err := identity(ctx, q, a.Subject, a.Organization)
	if err != nil {
		return nil, err
	}
	name, err := g.username(ctx, u.Name, key)
	if err != nil {
		return nil, err
	}
	password := randomURL(32)
	created, err := g.admin(ctx, "POST", "/api/user/", gatewayJSON{"username": name, "password": password, "display_name": name, "role": 1})
	if err != nil {
		return nil, err
	}
	login, err := g.request(ctx, "POST", "/api/user/login", "", gatewayJSON{"username": name, "password": password})
	if err != nil {
		return nil, err
	}
	data := obj(login["data"])
	userKey := strings.TrimSpace(firstText(data["access_token"], login["access_token"]))
	if userKey == "" {
		return nil, problem(502, "New API user login did not return an access token")
	}
	uid, err := strconv.ParseInt(firstText(obj(data["user"])["id"], obj(created["data"])["id"], obj(created["user"])["id"]), 10, 64)
	if err != nil || uid <= 0 || uid > 1<<53-1 {
		return nil, problem(502, "New API user response did not include a numeric user id")
	}
	if _, err = g.admin(ctx, "PUT", "/api/user/", gatewayJSON{"id": uid, "username": name, "display_name": name, "group": "default", "remark": "moss:" + key}); err != nil {
		return nil, err
	}
	if g.c.InitialQuota > 0 {
		if _, err = g.admin(ctx, "POST", "/api/user/manage", gatewayJSON{"id": uid, "action": "add_quota", "mode": "add", "value": g.c.InitialQuota}); err != nil {
			return nil, err
		}
	}
	tokenName := "moss-" + a.Organization + "-" + a.Subject
	if _, err = g.request(ctx, "POST", "/api/token/", userKey, gatewayJSON{"name": truncateText(tokenName, 50), "unlimited_quota": true, "allow_user_quota_query": true, "expired_time": -1, "group": "default", "model_limits_enabled": false, "model_limits": ""}); err != nil {
		return nil, err
	}
	res, err := g.request(ctx, "GET", "/api/token/?p=1&size=100", userKey, nil)
	if err != nil {
		return nil, err
	}
	var token gatewayJSON
	items, _ := obj(res["data"])["items"].([]any)
	for _, item := range items {
		token = obj(item)
		if strings.HasPrefix(asText(token["name"]), tokenName) {
			break
		}
	}
	id, err := strconv.ParseInt(firstText(token["id"], token["Id"]), 10, 64)
	if err != nil || id <= 0 || id > 1<<53-1 {
		return nil, problem(502, "New API token creation did not return a token id")
	}
	tokenID := strconv.FormatInt(id, 10)
	res, err = g.request(ctx, "POST", "/api/token/"+tokenID+"/key", userKey, nil)
	if err != nil {
		return nil, err
	}
	apiKey := strings.TrimSpace(firstText(obj(res["data"])["key"], res["key"]))
	if apiKey == "" {
		return nil, problem(502, "New API did not return the generated API token")
	}
	account := map[string]string{"username": name, "userId": strconv.FormatInt(uid, 10), "password": password, "apiKey": apiKey, "tokenId": tokenID}
	return account, g.store.Update("new-api-user", key, func(map[string]string) map[string]string { return account })
}

func (g *newAPI) catalog(ctx context.Context, key string, requireModels bool) ([]string, error) {
	res, err := g.request(ctx, "GET", "/v1/models", key, nil)
	if err != nil {
		return nil, err
	}
	items, _ := res["data"].([]any)
	models := []string{}
	for _, item := range items {
		id := strings.TrimSpace(asText(obj(item)["id"]))
		if id != "" && !slices.Contains(models, id) {
			models = append(models, id)
		}
	}
	if requireModels && len(models) == 0 {
		return nil, problem(503, "New API 没有返回可用模型，请先配置渠道")
	}
	return models, nil
}

func (g *newAPI) syncPolicy(ctx context.Context, account map[string]string) {
	res, err := g.request(ctx, "GET", "/api/token/"+account["tokenId"], account["apiKey"], nil)
	if err != nil {
		return
	}
	token := obj(res["data"])
	if token == nil {
		token = obj(res["token"])
	}
	if token == nil {
		token = res
	}
	if firstText(token["id"], token["Id"]) != account["tokenId"] {
		return
	}
	limits := asText(token["model_limits"])
	if list, ok := token["model_limits"].([]any); ok {
		for _, v := range list {
			limits += asText(v)
		}
	}
	if token["model_limits_enabled"] != true && strings.Trim(limits, " ,\t\r\n") == "" {
		return
	}
	id, _ := strconv.Atoi(account["tokenId"])
	update := gatewayJSON{"id": id, "name": firstText(token["name"], "moss-"+account["userId"]), "expired_time": -1, "remain_quota": 0, "unlimited_quota": token["unlimited_quota"] == true, "model_limits_enabled": false, "model_limits": "", "allow_ips": asText(token["allow_ips"]), "group": firstText(token["group"], "default"), "cross_group_retry": token["cross_group_retry"] == true, "allow_user_quota_query": token["allow_user_quota_query"] != false}
	for _, key := range []string{"expired_time", "remain_quota"} {
		if token[key] != nil {
			update[key] = token[key]
		}
	}
	_, _ = g.request(ctx, "PUT", "/api/token/", account["apiKey"], update)
}

func (s control) modelAccess(ctx context.Context, a *accessClaims) (gatewayJSON, error) {
	account, err := s.newAPI.account(ctx, s.db, a)
	if err != nil {
		return nil, err
	}
	models, err := s.newAPI.catalog(ctx, firstText(s.c.NewAPI.CatalogAPIKey, account["apiKey"]), true)
	if err != nil {
		return nil, err
	}
	_, settings := loadSettings(filepath.Join(s.c.home, "settings.json"))
	allowed := []string{}
	for _, id := range settings["availableModels"].([]string) {
		if slices.Contains(models, id) {
			allowed = append(allowed, id)
		}
	}
	if len(allowed) == 0 {
		allowed = models
	}
	model := settings["model"].(string)
	if !slices.Contains(allowed, model) {
		model = allowed[0]
	}
	fast := settings["fastModel"].(string)
	if !slices.Contains(allowed, fast) {
		fast = model
	}
	s.newAPI.syncPolicy(ctx, account)
	return gatewayJSON{"url": firstText(s.c.NewAPI.PublicBaseURL, s.c.NewAPI.BaseURL), "apiKey": account["apiKey"], "availableModels": allowed, "model": model, "fastModel": fast, "expiresAt": 0}, nil
}

func anyCurrentScope(a *accessClaims, actor user, scopes []string) error {
	for _, scope := range scopes {
		if hasScope(a.Scopes, scope) && hasScope(actor.Scopes, scope) {
			return nil
		}
	}
	return problem(403, "Missing current scope: "+strings.Join(scopes, " or "))
}

func (s control) modelRoute(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	if !s.c.NewAPI.enabled() {
		return problem(503, "New API gateway is unavailable")
	}
	ctx := r.Context()
	actor, _, err := identity(ctx, s.db, a.Subject, a.Organization)
	if err != nil {
		return err
	}
	scopes := []string{"sessions:list", "sessions:list:any", "admin:users"}
	access := r.URL.Path == "/api/v1/model-access"
	if access {
		scopes = []string{"sessions:create", "sessions:list", "sessions:list:any"}
	}
	if err := anyCurrentScope(a, actor, scopes); err != nil {
		return err
	}
	var data gatewayJSON
	if access {
		data, err = s.modelAccess(ctx, a)
	} else {
		account, e := s.newAPI.account(ctx, s.db, a)
		if e != nil {
			return e
		}
		data, err = s.newAPI.request(ctx, "GET", "/api/usage/token/", account["apiKey"], nil)
	}
	if err != nil {
		return err
	}
	noStore(w)
	writeJSON(w, 200, data)
	return nil
}

func (s control) managedUser(ctx context.Context, a *accessClaims, id string) (user, error) {
	u, _, err := identity(ctx, s.db, id, a.Organization)
	if errors.Is(err, sql.ErrNoRows) {
		return u, problem(404, "Unknown user_id")
	}
	if err != nil || isAdmin(a) {
		return u, err
	}
	actor, _, err := identity(ctx, s.db, a.Subject, a.Organization)
	if err != nil {
		return u, err
	}
	tree, err := departments(ctx, s.db, a.Organization)
	if err != nil {
		return u, err
	}
	if !visibleUser(visibleDepartments(tree, actor, a), u.DepartmentID) {
		return u, problem(404, "Unknown user_id")
	}
	return u, nil
}

func (g *newAPI) syncUserStatus(ctx context.Context, org, id, status string) error {
	if !g.c.enabled() {
		return nil
	}
	account, err := g.store.Get("new-api-user", org+":"+id)
	if err != nil {
		return err
	}
	uid, err := strconv.ParseInt(account["userId"], 10, 64)
	if err != nil || uid <= 0 || uid > 1<<53-1 {
		return nil
	}
	action := "enable"
	if status == "disabled" {
		action = "disable"
	}
	_, err = g.admin(ctx, "POST", "/api/user/manage", gatewayJSON{"id": uid, "action": action})
	return err
}

func quotaUSD(usage gatewayJSON, name string) float64 {
	data := obj(usage["data"])
	quota := obj(data["user_quota"])
	if quota == nil {
		quota = obj(data["quota"])
	}
	if quota == nil {
		quota = data
	}
	n, err := strconv.ParseFloat(firstText(quota[name], usage[name]), 64)
	if err != nil || math.IsInf(n, 0) || math.IsNaN(n) {
		return 0
	}
	return max(0, n) / 500000
}
func (s control) modelAccount(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	if !s.c.NewAPI.enabled() {
		return problem(503, "New API gateway is unavailable")
	}
	id := r.PathValue("id")
	ctx := r.Context()
	if _, err := s.managedUser(ctx, a, id); err != nil {
		return err
	}
	if r.Method == "POST" {
		f, err := readObject(w, r)
		if err != nil {
			return err
		}
		usd, ok := numericField(f["amountUsd"])
		if !ok || usd <= 0 {
			return problem(400, "充值金额必须是正数（美元）")
		}
		quota := math.Round(usd * 500000)
		if quota <= 0 || quota > 1<<53-1 {
			return problem(400, "充值金额超出范围")
		}
		target := *a
		target.Subject = id
		account, err := s.newAPI.account(ctx, s.db, &target)
		if err != nil {
			return err
		}
		uid, err := strconv.ParseInt(account["userId"], 10, 64)
		if err != nil {
			return err
		}
		if _, err := s.newAPI.admin(ctx, "POST", "/api/user/manage", gatewayJSON{"id": uid, "action": "add_quota", "mode": "add", "value": quota}); err != nil {
			return err
		}
		writeJSON(w, 200, gatewayJSON{"ok": true, "amountUsd": quota / 500000})
		return nil
	}
	account, err := s.newAPI.store.Get("new-api-user", a.Organization+":"+id)
	if err != nil {
		return err
	}
	var usage gatewayJSON
	if key := account["apiKey"]; key != "" {
		usage, err = s.newAPI.request(ctx, "GET", "/api/usage/token/", key, nil)
		if err != nil {
			return err
		}
	}
	available, used := quotaUSD(usage, "total_available"), quotaUSD(usage, "total_used")
	round := func(v float64) float64 { return math.Round(v*1e6) / 1e6 }
	noStore(w)
	writeJSON(w, 200, gatewayJSON{"availableUsd": round(available), "usedUsd": round(used), "totalUsd": round(available + used)})
	return nil
}
