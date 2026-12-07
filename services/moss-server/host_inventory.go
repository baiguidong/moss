package main

import (
	"encoding/json"
	"net/http"
	"time"
)

func (s control) hostList(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	ctx := r.Context()
	inventory := r.URL.Path == "/api/v1/hosts/inventory"
	all := r.URL.Query().Get("all") == "true"
	if inventory {
		all = hasScope(a.Scopes, "admin:users")
	}
	if all {
		if err := currentScope(ctx, s.db, a, "admin:users"); err != nil {
			return err
		}
	}
	actor, _, err := identity(ctx, s.db, a.Subject, a.Organization)
	if err != nil {
		return err
	}
	owners := map[string]string{actor.ID: actor.Name}
	if all {
		tree, err := departments(ctx, s.db, a.Organization)
		if err != nil {
			return err
		}
		visible := visibleDepartments(tree, actor, a)
		rows, err := s.db.QueryContext(ctx, "SELECT id,name,department_id FROM users WHERE org_id=? AND deleted_at IS NULL", a.Organization)
		if err != nil {
			return err
		}
		for rows.Next() {
			var id, name string
			var dep *string
			if err := rows.Scan(&id, &name, &dep); err != nil {
				rows.Close()
				return err
			}
			if visibleUser(visible, dep) {
				if name == "" {
					name = id
				}
				owners[id] = name
			}
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return err
		}
	}
	rows, err := s.db.QueryContext(ctx, `SELECT h.id,h.user_id,h.name,h.kind,h.version,h.platform,h.last_seen,h.status_json,u.status,u.deleted_at,COALESCE(ha.revoked,0),hm.host_id FROM hosts h
 JOIN users u ON u.id=h.user_id AND u.org_id=h.org_id LEFT JOIN host_access ha ON ha.host_id=h.id LEFT JOIN host_mailboxes hm ON hm.org_id=h.org_id AND hm.user_id=h.user_id
 WHERE h.org_id=? AND NOT EXISTS(SELECT 1 FROM host_archives arch WHERE arch.host_id=h.id) ORDER BY h.last_seen DESC`, a.Organization)
	if err != nil {
		return err
	}
	hosts := []map[string]any{}
	for rows.Next() {
		var id, userID, name, kind, version, platform, statusJSON, status string
		var seen int64
		var deleted *int64
		var revoked bool
		var mailbox *string
		if err := rows.Scan(&id, &userID, &name, &kind, &version, &platform, &seen, &statusJSON, &status, &deleted, &revoked, &mailbox); err != nil {
			rows.Close()
			return err
		}
		owner, ok := owners[userID]
		if !ok {
			continue
		}
		access := accessState(status, deleted, revoked)
		host := map[string]any{"id": id, "hostId": id, "orgId": a.Organization, "userId": userID, "name": name, "kind": kind, "version": version, "platform": platform, "lastSeen": seen, "online": seen > time.Now().UnixMilli()-90000, "status": json.RawMessage(statusJSON), "access": access, "mailbox": mailbox != nil && *mailbox == id}
		if inventory {
			host["owner"] = owner
		}
		hosts = append(hosts, host)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	result := map[string]any{"hosts": hosts}
	if inventory {
		code, raw, err := workerRequest(ctx, "GET", "/workers/environments", nil)
		if err != nil {
			return err
		}
		var upstream []map[string]any
		available := code == 200 && json.Unmarshal(raw, &upstream) == nil && upstream != nil
		environments := []map[string]any{}
		for _, item := range upstream {
			owner, ok := owners[asText(item["userId"])]
			if !ok || item["orgId"] != a.Organization {
				continue
			}
			entry := map[string]any{"owner": owner}
			for _, key := range []string{"id", "userId", "workerId", "version", "state", "autoUpgrade"} {
				if v, ok := item[key]; ok {
					entry[key] = v
				}
			}
			environments = append(environments, entry)
		}
		var org string
		if err := s.db.QueryRowContext(ctx, "SELECT id FROM organizations ORDER BY created_at LIMIT 1").Scan(&org); err != nil {
			return err
		}
		result["environments"] = environments
		result["cloudAvailable"] = available
		result["manageWorkers"] = hasScope(a.Scopes, "admin:settings") && org == a.Organization
	}
	writeJSON(w, 200, result)
	return nil
}
