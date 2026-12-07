package main

import (
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
)

func resourceKind(segment string) string {
	switch segment {
	case "skill", "skills":
		return "skill"
	case "expert", "experts":
		return "expert"
	}
	return ""
}
func resourceBody(w http.ResponseWriter, r *http.Request, limit int64) (settingObject, error) {
	f, err := readLimitedObject(w, r, limit)
	if err != nil {
		return nil, err
	}
	return decodeFields(f)
}
func (s control) managedRoute(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/api/v1/managed-resources/"), "/")
	manifest := len(parts) == 1 && parts[0] == "manifest" && r.Method == "GET"
	download := len(parts) == 3 && resourceKind(parts[0]) != "" && parts[2] == "download" && r.Method == "GET"
	scope := "admin:settings"
	if manifest || download {
		scope = "sessions:create"
	}
	if err := currentScope(r.Context(), s.db, a, scope); err != nil {
		return err
	}
	dir := filepath.Join(s.c.home, "managed-resources")
	if len(parts) == 2 && parts[0] == "hub" && r.Method == "GET" && (parts[1] == "skills" || parts[1] == "experts") {
		result, err := listHub(r.Context(), resourceKind(parts[1]), r.URL.Query())
		if err != nil {
			return err
		}
		if r.URL.Query().Get("view") == "cards" {
			noStore(w)
		}
		writeJSON(w, 200, result)
		return nil
	}
	if parts[0] == "users" {
		return s.resourceAuthorization(w, r, a, dir, parts)
	}
	kind := resourceKind(parts[0])
	if !manifest && kind == "" {
		return problem(404, "Not found")
	}
	if r.Method == "POST" && (len(parts) == 1 || len(parts) == 2 && (parts[1] == "install" || parts[1] == "install-from-hub")) {
		body, err := resourceBody(w, r, 256<<20)
		if err != nil {
			return err
		}
		var data []byte
		if len(parts) == 2 && parts[1] == "install-from-hub" {
			data, err = prepareHubInstall(r.Context(), kind, body)
		} else {
			data, err = decodePackage(asText(body["package_base64"]))
			if err != nil {
				return problem(400, "资源 ZIP 无效")
			}
		}
		if err != nil {
			return err
		}
		resourceLock.Lock()
		defer resourceLock.Unlock()
		m, err := loadResources(dir)
		if err != nil {
			return err
		}
		item, err := m.install(dir, a.Organization, kind, body, data)
		if err != nil {
			return err
		}
		writeJSON(w, 200, settingObject{"resource": item})
		return nil
	}
	resourceLock.Lock()
	defer resourceLock.Unlock()
	m, err := loadResources(dir)
	if err != nil {
		return err
	}
	if manifest || download {
		_, settings := loadSettings(filepath.Join(s.c.home, "settings.json"))
		enabled := section(settings, "resourceControl")["enforceServerManagedSkillsExperts"] == true
		if manifest {
			resources := []settingObject{}
			for _, v := range m.list(a.Organization, "") {
				if !m.visible(v, a.Subject) {
					continue
				}
				item := settingObject{"icon": resourceIcon(dir, v, nil)}
				for _, key := range []string{"id", "kind", "slug", "displayName", "description", "category", "version", "sha256"} {
					item[key] = v[key]
				}
				resources = append(resources, item)
			}
			noStore(w)
			writeJSON(w, 200, settingObject{"orgId": a.Organization, "userId": a.Subject, "enabled": enabled, "resources": resources})
			return nil
		}
		v := m.find(a.Organization, kind, parts[1], true)
		if !enabled || !m.visible(v, a.Subject) {
			return problem(404, "Not found")
		}
		f, err := os.Open(resourcePackagePath(dir, v))
		if errors.Is(err, os.ErrNotExist) {
			return problem(404, "Not found")
		}
		if err != nil {
			return err
		}
		defer f.Close()
		info, err := f.Stat()
		if err != nil {
			return err
		}
		w.Header().Set("Content-Length", strconv.FormatInt(info.Size(), 10))
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Set("X-Moss-Resource-Sha256", asText(v["sha256"]))
		_, _ = io.Copy(w, f)
		return nil
	}
	if len(parts) == 1 && r.Method == "GET" {
		writeJSON(w, 200, settingObject{"resources": m.display(dir, m.list(a.Organization, kind))})
		return nil
	}
	if len(parts) == 2 && (r.Method == "PATCH" || r.Method == "DELETE") {
		v := m.find(a.Organization, kind, parts[1], false)
		if r.Method == "PATCH" {
			f, err := resourceBody(w, r, 1<<20)
			if err != nil {
				return err
			}
			enabled, ok := f["enabled"].(bool)
			if !ok {
				return problem(400, "Invalid enabled")
			}
			if v == nil {
				return problem(404, "Not found")
			}
			v["enabled"] = enabled
			v["updatedAt"] = time.Now().UnixMilli()
			if err = m.persist(dir); err != nil {
				return err
			}
			writeJSON(w, 200, settingObject{"resource": v})
			return nil
		}
		if v == nil {
			return problem(404, "Not found")
		}
		id := parts[1]
		m.Resources = slices.DeleteFunc(m.Resources, func(it settingObject) bool { return it["orgId"] == a.Organization && it["id"] == id })
		for key, ids := range m.Grants {
			m.Grants[key] = slices.DeleteFunc(ids, func(x string) bool { return x == id })
		}
		if err = m.persist(dir); err != nil {
			return err
		}
		m.discard(dir, v)
		writeJSON(w, 200, settingObject{"ok": true})
		return nil
	}
	return problem(405, "Method not allowed")
}
func (s control) resourceDirectory(ctx context.Context, a *accessClaims) ([]settingObject, []settingObject, error) {
	tree, err := departments(ctx, s.db, a.Organization)
	if err != nil {
		return nil, nil, err
	}
	actor, _, err := identity(ctx, s.db, a.Subject, a.Organization)
	if err != nil {
		return nil, nil, err
	}
	visible := visibleDepartments(tree, actor, a)
	departments := []settingObject{}
	users := []settingObject{}
	for _, d := range tree {
		if visible == nil || visible[d.ID] {
			departments = append(departments, settingObject{"id": d.ID, "parentId": d.Parent, "name": d.Name})
		}
	}
	rows, err := s.db.QueryContext(ctx, "SELECT id,name,email,department_id FROM users WHERE org_id=? AND deleted_at IS NULL ORDER BY created_at", a.Organization)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id, name string
		var email, dep *string
		if err := rows.Scan(&id, &name, &email, &dep); err != nil {
			return nil, nil, err
		}
		if visibleUser(visible, dep) {
			users = append(users, settingObject{"id": id, "name": name, "email": email, "departmentId": dep})
		}
	}
	return users, departments, rows.Err()
}
func resourceIDs(body settingObject, key string, emptyOK bool) ([]string, error) {
	values, ok := body[key].([]any)
	if !ok {
		return nil, problem(400, "Invalid "+key)
	}
	result := []string{}
	seen := map[string]bool{}
	for _, v := range values {
		id, ok := v.(string)
		if !ok || (!emptyOK && id == "") {
			return nil, problem(400, "Invalid "+key)
		}
		if !seen[id] {
			seen[id] = true
			result = append(result, id)
		}
	}
	return result, nil
}
func (s control) resourceAuthorization(w http.ResponseWriter, r *http.Request, a *accessClaims, dir string, parts []string) error {
	users, deps, err := s.resourceDirectory(r.Context(), a)
	if err != nil {
		return err
	}
	if len(parts) == 1 && r.Method == "GET" {
		noStore(w)
		writeJSON(w, 200, settingObject{"users": users, "departments": deps})
		return nil
	}
	visible := map[string]bool{}
	for _, v := range users {
		visible[asText(v["id"])] = true
	}
	resourceLock.Lock()
	defer resourceLock.Unlock()
	m, err := loadResources(dir)
	if err != nil {
		return err
	}
	if len(parts) == 4 && parts[3] == "policy" && (parts[2] == "skills" || parts[2] == "experts") {
		user, kind := parts[1], resourceKind(parts[2])
		if !visible[user] {
			return problem(404, "Unknown user_id")
		}
		switch r.Method {
		case "GET":
			noStore(w)
			writeJSON(w, 200, settingObject{"resource_ids": m.assigned(a.Organization, user, kind)})
			return nil
		case "PUT":
			f, err := resourceBody(w, r, 1<<20)
			if err != nil {
				return err
			}
			ids, err := resourceIDs(f, "resource_ids", true)
			if err != nil {
				return err
			}
			for _, id := range ids {
				if m.find(a.Organization, kind, id, false) == nil {
					return problem(400, "授权清单包含未知资源")
				}
			}
			m.Grants[grantKey(a.Organization, user, kind)] = ids
			if err = m.persist(dir); err != nil {
				return err
			}
			writeJSON(w, 200, settingObject{"ok": true})
			return nil
		}
		return problem(405, "Method not allowed")
	}
	if len(parts) != 3 || parts[2] != "assignments" || (parts[1] != "skills" && parts[1] != "experts") {
		return problem(404, "Not found")
	}
	if r.Method != "POST" && r.Method != "PATCH" {
		return problem(405, "Method not allowed")
	}
	f, err := resourceBody(w, r, 2<<20)
	if err != nil {
		return err
	}
	ids, err := resourceIDs(f, "user_ids", false)
	if err != nil {
		return err
	}
	if len(ids) == 0 {
		return problem(400, "请选择授权用户")
	}
	for _, id := range ids {
		if !visible[id] {
			return problem(404, "请选择可管理的用户")
		}
	}
	kind := resourceKind(parts[1])
	if r.Method == "PATCH" {
		add, err := resourceIDs(f, "add", false)
		if err != nil {
			return err
		}
		remove, err := resourceIDs(f, "remove", false)
		if err != nil {
			return err
		}
		for _, id := range slices.Concat(add, remove) {
			if m.find(a.Organization, kind, id, false) == nil || slices.Contains(add, id) && slices.Contains(remove, id) {
				return problem(400, "授权变更包含无效或冲突的资源")
			}
		}
		for _, user := range ids {
			assigned := slices.DeleteFunc(m.assigned(a.Organization, user, kind), func(id string) bool { return slices.Contains(remove, id) })
			for _, id := range add {
				if !slices.Contains(assigned, id) {
					assigned = append(assigned, id)
				}
			}
			m.Grants[grantKey(a.Organization, user, kind)] = assigned
		}
		if err = m.persist(dir); err != nil {
			return err
		}
	}
	counts := map[string]int{}
	for _, user := range ids {
		for _, id := range m.assigned(a.Organization, user, kind) {
			counts[id]++
		}
	}
	noStore(w)
	writeJSON(w, 200, settingObject{"assigned_counts": counts})
	return nil
}
