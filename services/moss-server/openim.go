package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

type imConfig struct {
	Enabled                                                       bool
	InstanceID, APIURL, WSURL, AdminUserID, Secret, WebhookSecret string
	RequestTimeoutMs                                              int
}
type openIM struct {
	mu      sync.Mutex
	config  imConfig
	token   string
	expires time.Time
}
type imConnection struct {
	state  *openIM
	config imConfig
}

func (s control) imConnection() imConnection {
	_, state := loadSettings(filepath.Join(s.c.home, "settings.json"))
	m := section(state, "openIM")
	return imConnection{s.im, imConfig{m["enabled"].(bool), m["instanceId"].(string), m["apiUrl"].(string), m["wsUrl"].(string), m["adminUserId"].(string), m["secret"].(string), m["webhookSecret"].(string), m["requestTimeoutMs"].(int)}}
}
func (c imConfig) enabled() bool {
	return c.Enabled && c.APIURL != "" && c.WSURL != "" && c.Secret != ""
}
func (c imConnection) post(ctx context.Context, path string, body any, token string) (settingObject, error) {
	if !c.config.enabled() {
		return nil, problem(503, "即时消息服务尚未配置，请联系管理员配置 Moss Server 的 OpenIM 连接。")
	}
	raw, err := json.Marshal(body)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, time.Duration(c.config.RequestTimeoutMs)*time.Millisecond)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "POST", c.config.APIURL+path, bytes.NewReader(raw))
	if err != nil {
		return nil, problem(502, "无法连接 OpenIM：fetch failed")
	}
	req.Header.Set("Content-Type", "application/json; charset=utf-8")
	req.Header.Set("operationID", uuid.NewString())
	if token != "" {
		req.Header.Set("token", token)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return nil, problem(502, "无法连接 OpenIM：The operation was aborted due to timeout")
		}
		return nil, problem(502, "无法连接 OpenIM：fetch failed")
	}
	defer res.Body.Close()
	var payload struct {
		ErrCode        *int
		ErrMsg, ErrDlt string
		Data           settingObject
	}
	if err = json.NewDecoder(res.Body).Decode(&payload); err != nil {
		return nil, problem(502, fmt.Sprintf("OpenIM 返回了无效响应 (%d)", res.StatusCode))
	}
	if res.StatusCode/100 != 2 || payload.ErrCode == nil || *payload.ErrCode != 0 {
		return nil, problem(502, "OpenIM 请求失败："+firstText(payload.ErrDlt, payload.ErrMsg, res.Status))
	}
	return payload.Data, nil
}
func imLifetime(data settingObject) float64 {
	ttl, err := strconv.ParseFloat(asText(data["expireTimeSeconds"]), 64)
	if err != nil || ttl == 0 {
		return 3600
	}
	return max(ttl, 60)
}
func (c imConnection) adminToken(ctx context.Context, force bool) (string, error) {
	c.state.mu.Lock()
	defer c.state.mu.Unlock()
	if !force && c.state.config == c.config && time.Now().Add(time.Minute).Before(c.state.expires) {
		return c.state.token, nil
	}
	res, err := c.post(ctx, "/auth/get_admin_token", settingObject{"secret": c.config.Secret, "userID": c.config.AdminUserID}, "")
	if err != nil {
		return "", err
	}
	token := settingString(res["token"])
	if token == "" {
		return "", problem(502, "OpenIM 未返回管理员 token")
	}
	c.state.config = c.config
	c.state.token = token
	c.state.expires = time.Now().Add(time.Duration(imLifetime(res)) * time.Second)
	return token, nil
}
func (c imConnection) admin(ctx context.Context, path string, body any) (settingObject, error) {
	for retry := 0; ; retry++ {
		token, err := c.adminToken(ctx, retry > 0)
		var data settingObject
		if err == nil {
			data, err = c.post(ctx, path, body, token)
		}
		if err == nil || retry == 1 || !strings.Contains(strings.ToLower(err.Error()), "token") {
			return data, err
		}
	}
}
func imID(instance, org, id string) string {
	return "moss_" + tokenHash(strings.Join([]string{instance, org, id}, "\x00"))[:32]
}
func (s control) imUser(ctx context.Context, org, id string) (user, error) {
	u, _, err := identity(ctx, s.db, id, org)
	if errors.Is(err, sql.ErrNoRows) {
		return u, problem(404, "用户不存在")
	}
	if err == nil && u.Status != "active" {
		return u, problem(403, "用户已停用")
	}
	return u, err
}
func (c imConnection) registered(ctx context.Context, id string) (bool, error) {
	data, err := c.admin(ctx, "/user/account_check", settingObject{"checkUserIDs": []string{id}})
	if err != nil {
		return false, err
	}
	items, _ := data["results"].([]any)
	for _, item := range items {
		row := obj(item)
		if row["userID"] == id && row["accountStatus"] == float64(1) {
			return true, nil
		}
	}
	return false, nil
}
func (s control) provisionIM(ctx context.Context, c imConnection, u user) (string, error) {
	now := time.Now().UnixMilli()
	q := "INSERT INTO openim_bindings(id,org_id,user_id,instance_id,openim_user_id,profile_hash,created_at,updated_at) VALUES (?,?,?,?,?,'',?,?)"
	if s.c.Database.Driver == "mysql" {
		q += " ON DUPLICATE KEY UPDATE id=id"
	} else {
		q += " ON CONFLICT DO NOTHING"
	}
	_, err := s.db.ExecContext(ctx, q, uuid.NewString(), u.OrgID, u.ID, c.config.InstanceID, imID(c.config.InstanceID, u.OrgID, u.ID), now, now)
	if err != nil {
		return "", err
	}
	var id, profile string
	var provisioned *int64
	err = s.db.QueryRowContext(ctx, "SELECT openim_user_id,profile_hash,provisioned_at FROM openim_bindings WHERE org_id=? AND user_id=? AND instance_id=?", u.OrgID, u.ID, c.config.InstanceID).Scan(&id, &profile, &provisioned)
	if err != nil {
		return "", err
	}
	registered, err := c.registered(ctx, id)
	if err != nil {
		return "", err
	}
	email := ""
	if u.Email != nil {
		email = *u.Email
	}
	hash := tokenHash(u.Name + "\x00" + email)
	if registered && provisioned != nil && profile == hash {
		return id, nil
	}
	ex, _ := json.Marshal(map[string]string{"mossOrgId": u.OrgID, "mossUserId": u.ID})
	info := settingObject{"userID": id, "nickname": u.Name, "faceURL": "", "ex": string(ex)}
	if !registered {
		_, err = c.admin(ctx, "/user/user_register", settingObject{"users": []settingObject{info}})
		if err != nil {
			found, e := c.registered(ctx, id)
			if e != nil {
				return "", e
			}
			if !found {
				return "", err
			}
			registered = true
		}
	}
	if registered {
		if _, err = c.admin(ctx, "/user/update_user_info", settingObject{"userInfo": info}); err != nil {
			return "", err
		}
	}
	now = time.Now().UnixMilli()
	_, err = s.db.ExecContext(ctx, "UPDATE openim_bindings SET profile_hash=?,provisioned_at=?,updated_at=? WHERE org_id=? AND user_id=? AND instance_id=?", hash, now, now, u.OrgID, u.ID, c.config.InstanceID)
	return id, err
}
func (s control) syncIM(ctx context.Context, u user) error {
	c := s.imConnection()
	if !c.config.enabled() {
		return nil
	}
	if u.Status == "active" {
		_, err := s.provisionIM(ctx, c, u)
		return err
	}
	var id string
	err := s.db.QueryRowContext(ctx, "SELECT openim_user_id FROM openim_bindings WHERE org_id=? AND user_id=? AND instance_id=? AND provisioned_at IS NOT NULL", u.OrgID, u.ID, c.config.InstanceID).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	results := make(chan error, 8)
	for i := 1; i <= 8; i++ {
		go func() {
			_, err := c.admin(ctx, "/auth/force_logout", settingObject{"platformID": i, "userID": id})
			results <- err
		}()
	}
	failures := 0
	for range 8 {
		if <-results != nil {
			failures++
		}
	}
	if failures > 0 {
		return problem(502, fmt.Sprintf("OpenIM 会话撤销失败 (%d/8)，请重试停用操作", failures))
	}
	return nil
}

func (s control) bindIMGroup(ctx context.Context, c imConnection, a *accessClaims, id string) error {
	q := "INSERT INTO openim_group_bindings(id,org_id,instance_id,openim_group_id,created_by_user_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?)"
	if s.c.Database.Driver == "mysql" {
		q += " ON DUPLICATE KEY UPDATE org_id=VALUES(org_id),updated_at=VALUES(updated_at)"
	} else {
		q += " ON CONFLICT(instance_id,openim_group_id) DO UPDATE SET org_id=excluded.org_id,updated_at=excluded.updated_at"
	}
	now := time.Now().UnixMilli()
	_, err := s.db.ExecContext(ctx, q, uuid.NewString(), a.Organization, c.config.InstanceID, id, a.Subject, now, now)
	return err
}
func (s control) imRoute(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	ctx := r.Context()
	c := s.imConnection()
	var f fields
	if r.Method == "POST" {
		var err error
		f, err = readObject(w, r)
		if err != nil {
			return err
		}
	}
	path := strings.TrimPrefix(r.URL.Path, "/api/v1/im/")
	platform, _ := numericField(f["platform_id"])
	target := strings.TrimSpace(stringField(f, "user_id"))
	if path == "session" && !(math.Floor(platform) >= 1 && math.Floor(platform) <= 8) {
		return problem(400, "Invalid platform_id")
	}
	if path == "direct-session" && target == "" {
		return problem(400, "Missing user_id")
	}
	scope := "im:use"
	if path == "directory" {
		scope = "directory:read"
	}
	if !hasScope(a.Scopes, scope) {
		return problem(403, "Missing required scope: "+scope)
	}
	switch path {
	case "directory":
		return s.imDirectory(w, r, a, c)
	case "health":
		enabled := c.config.enabled()
		if enabled {
			if _, err := c.adminToken(ctx, false); err != nil {
				return err
			}
		}
		writeJSON(w, 200, settingObject{"enabled": enabled, "connected": enabled, "instanceId": c.config.InstanceID, "rtcEnabled": false})
	case "session", "direct-session":
		if path == "session" {
			target = a.Subject
		}
		u, err := s.imUser(ctx, a.Organization, target)
		if err != nil {
			return err
		}
		if path == "direct-session" && a.Subject == target {
			return problem(400, "不能与自己创建会话")
		}
		id, err := s.provisionIM(ctx, c, u)
		if err != nil {
			return err
		}
		if path == "direct-session" {
			writeJSON(w, 200, settingObject{"userID": id, "name": u.Name, "email": u.Email})
			return nil
		}
		data, err := c.admin(ctx, "/auth/get_user_token", settingObject{"platformID": int(platform), "userID": id})
		if err != nil {
			return err
		}
		token := settingString(data["token"])
		if token == "" {
			return problem(502, "OpenIM 未返回用户 token")
		}
		noStore(w)
		writeJSON(w, 200, settingObject{"available": true, "userID": id, "imToken": token, "expiresIn": imLifetime(data), "apiAddr": c.config.APIURL, "wsAddr": c.config.WSURL, "rtcEnabled": false, "capabilities": settingObject{"createGroup": hasScope(u.Scopes, "im:group:create")}, "user": settingObject{"id": u.ID, "name": u.Name, "email": u.Email, "orgId": u.OrgID}})
	case "group-session":
		if !hasScope(a.Scopes, "im:group:create") {
			return problem(403, "Missing required scope: im:group:create")
		}
		ids, _ := f.strings("user_ids")
		if len(ids) < 2 {
			return problem(400, "创建群聊至少选择两名成员")
		}
		for _, id := range ids {
			if id == a.Subject {
				return problem(400, "无需重复选择自己")
			}
		}
		members := []string{}
		for _, id := range append(ids, a.Subject) {
			u, err := s.imUser(ctx, a.Organization, id)
			if err != nil {
				return err
			}
			m, err := s.provisionIM(ctx, c, u)
			if err != nil {
				return err
			}
			if id != a.Subject {
				members = append(members, m)
			}
		}
		id := "moss_" + strings.ReplaceAll(uuid.NewString(), "-", "")
		if err := s.bindIMGroup(ctx, c, a, id); err != nil {
			return err
		}
		writeJSON(w, 200, settingObject{"groupID": id, "memberUserIDs": members})
	}
	return nil
}
