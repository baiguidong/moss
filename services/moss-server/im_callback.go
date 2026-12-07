package main

import (
	"context"
	"crypto/subtle"
	"database/sql"
	"errors"
	"net/http"
	"strings"

	"github.com/google/uuid"
)

type imMember struct {
	org, id        string
	active, create bool
}

func (s control) imMember(ctx context.Context, instance, id string) (imMember, error) {
	var m imMember
	err := s.db.QueryRowContext(ctx, "SELECT org_id,user_id FROM openim_bindings WHERE instance_id=? AND openim_user_id=?", instance, id).Scan(&m.org, &m.id)
	if errors.Is(err, sql.ErrNoRows) {
		return m, nil
	}
	if err != nil {
		return m, err
	}
	u, _, err := identity(ctx, s.db, m.id, m.org)
	if errors.Is(err, sql.ErrNoRows) {
		return m, nil
	}
	if err == nil && u.Status == "active" {
		m.active = hasScope(u.Scopes, "im:use")
		m.create = hasScope(u.Scopes, "im:group:create")
	}
	return m, err
}
func webhookDecision(detail string) settingObject {
	if detail != "" {
		return settingObject{"actionCode": 0, "errCode": 403, "errMsg": "Moss authorization rejected the operation", "errDlt": detail, "nextCode": 1}
	}
	return settingObject{"actionCode": 0, "errCode": 0, "errMsg": "", "errDlt": "", "nextCode": 0}
}
func (s control) evaluateIM(ctx context.Context, c imConnection, command string, p settingObject) (settingObject, error) {
	allowed := webhookDecision("")
	group := settingString(p["groupID"])
	sender := settingString(p["sendID"])
	var ids []string
	switch command {
	case "callbackBeforeSendSingleMsgCommand", "callbackBeforeSendGroupMsgCommand":
		if sender == c.config.AdminUserID {
			return allowed, nil
		}
		ids = []string{sender}
		if command == "callbackBeforeSendSingleMsgCommand" {
			ids = append(ids, settingString(p["recvID"]))
		}
	case "callbackBeforeCreateGroupCommand", "callbackBeforeMembersJoinGroupCommand":
		field := "memberList"
		if command == "callbackBeforeCreateGroupCommand" {
			field = "initMemberList"
		}
		items, _ := p[field].([]any)
		for _, item := range items {
			id := settingString(obj(item)["userID"])
			if id != "" || field == "memberList" {
				ids = append(ids, id)
			}
		}
		if field == "initMemberList" {
			actor := settingString(p["ownerUserID"])
			if actor == "" {
				actor = settingString(p["creatorUserID"])
			}
			if actor == "" && len(ids) > 0 {
				actor = ids[0]
			}
			ids = append([]string{actor}, ids...)
		}
	case "callbackBeforeJoinGroupCommand":
		ids = []string{settingString(p["applyID"])}
	case "callbackBeforeInviteJoinGroupCommand":
		items, _ := p["invitedUserIDs"].([]any)
		for _, id := range items {
			ids = append(ids, settingString(id))
		}
	default:
		return allowed, nil
	}
	members := []imMember{}
	found := false
	for _, id := range ids {
		m, err := s.imMember(ctx, c.config.InstanceID, id)
		if err != nil {
			return nil, err
		}
		if m.id != "" {
			found = true
		}
		members = append(members, m)
	}
	if command == "callbackBeforeSendSingleMsgCommand" {
		if found && (!members[0].active || !members[1].active || members[0].org != members[1].org) {
			return webhookDecision("只能向当前 Moss 组织中的启用用户发送消息"), nil
		}
		return allowed, nil
	}
	if command == "callbackBeforeCreateGroupCommand" {
		if !found {
			return allowed, nil
		}
		actor := members[0]
		for _, m := range members {
			if m.id == "" || m.org != actor.org {
				return webhookDecision("群聊成员必须全部属于同一个 Moss 组织"), nil
			}
		}
		if !actor.create {
			return webhookDecision("当前用户没有创建群聊权限"), nil
		}
		for _, m := range members {
			if !m.active {
				return webhookDecision("群聊成员包含已停用或无即时消息权限的用户"), nil
			}
		}
		if group == "" {
			group = "moss_" + strings.ReplaceAll(uuid.NewString(), "-", "")
		}
		err := s.bindIMGroup(ctx, c, &accessClaims{Organization: actor.org, Subject: actor.id}, group)
		allowed["groupID"] = group
		return allowed, err
	}
	var org string
	err := s.db.QueryRowContext(ctx, "SELECT org_id FROM openim_group_bindings WHERE instance_id=? AND openim_group_id=?", c.config.InstanceID, group).Scan(&org)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if org == "" && !found {
		return allowed, nil
	}
	for _, m := range members {
		if org == "" || !m.active || org != m.org {
			reason := map[string]string{"callbackBeforeSendGroupMsgCommand": "不能向其他 Moss 组织的群聊发送消息", "callbackBeforeJoinGroupCommand": "不能加入其他 Moss 组织的群聊", "callbackBeforeInviteJoinGroupCommand": "只能邀请当前 Moss 组织中的启用用户", "callbackBeforeMembersJoinGroupCommand": "群成员必须属于当前 Moss 组织"}
			return webhookDecision(reason[command]), nil
		}
	}
	return allowed, nil
}
func (s control) imCallback(w http.ResponseWriter, r *http.Request) {
	c := s.imConnection()
	if !c.config.enabled() || c.config.WebhookSecret == "" || subtle.ConstantTimeCompare([]byte(tokenHash(r.PathValue("secret"))), []byte(tokenHash(c.config.WebhookSecret))) != 1 {
		sendError(w, problem(404, "Not found"))
		return
	}
	f, err := readLimitedObject(w, r, 512<<10)
	if err != nil {
		sendError(w, err)
		return
	}
	p, err := decodeFields(f)
	if err != nil {
		sendError(w, err)
		return
	}
	answer, err := s.evaluateIM(r.Context(), c, r.PathValue("command"), p)
	if err != nil {
		sendError(w, err)
		return
	}
	noStore(w)
	writeJSON(w, 200, answer)
}
