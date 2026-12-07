package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"log"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

type fields map[string]json.RawMessage

func (f fields) str(key string) (string, bool) {
	var value *string
	if json.Unmarshal(f[key], &value) != nil || value == nil {
		return "", false
	}
	return *value, true
}

func (f fields) nullableID(key string) (*string, bool) {
	if string(f[key]) == "null" {
		return nil, true
	}
	value, ok := f.str(key)
	value = strings.TrimSpace(value)
	if value == "" {
		return nil, ok
	}
	return &value, true
}

func (f fields) strings(key string) ([]string, bool) {
	var values []json.RawMessage
	if json.Unmarshal(f[key], &values) != nil || values == nil {
		return nil, false
	}
	result := []string{}
	for _, raw := range values {
		var s *string
		if json.Unmarshal(raw, &s) == nil && s != nil {
			v := strings.TrimSpace(*s)
			if v != "" && !slices.Contains(result, v) {
				result = append(result, v)
			}
		}
	}
	return result, true
}

func problem(status int, message string) error { return &apiError{status, message, false} }
func isAdmin(a *accessClaims) bool {
	return a.Role == "admin" || slices.Contains(a.SystemRoles, "admin")
}

type mutation func(context.Context, *sql.Tx, *http.Request, *accessClaims, fields) (any, error)

func (s control) change(scope string, adminOnly bool, fn mutation) http.HandlerFunc {
	return s.authorized(scope, func(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
		if adminOnly && !isAdmin(a) {
			return problem(403, "System administrator permission is required")
		}
		var body fields
		var err error
		if r.Method != "DELETE" {
			body, err = readObject(w, r)
			if err != nil {
				return err
			}
		}
		tx, err := beginWrite(r.Context(), s.db, s.c.Database.Driver)
		if err != nil {
			return err
		}
		defer tx.Rollback()
		result, err := fn(r.Context(), tx, r, a, body)
		if err != nil {
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
		if r.Pattern == "PATCH /api/v1/users/{id}" {
			updated := result.(map[string]any)["user"].(user)
			if err := s.syncIM(r.Context(), updated); err != nil {
				if updated.Status == "disabled" {
					return err
				}
				log.Print("Unable to synchronize OpenIM user ", updated.ID)
			}
			if _, ok := body.str("status"); ok {
				status := updated.Status
				err := s.newAPI.syncUserStatus(r.Context(), a.Organization, r.PathValue("id"), strings.TrimSpace(status))
				if err != nil {
					if strings.TrimSpace(status) == "disabled" {
						return err
					}
					log.Print("Unable to synchronize New API user status for ", r.PathValue("id"))
				}
			}
		}
		if r.Pattern == "DELETE /api/v1/users/{id}" {
			if err := s.syncIM(r.Context(), user{ID: r.PathValue("id"), OrgID: a.Organization, Status: "disabled"}); err != nil {
				log.Print("Unable to stop deleted OpenIM user connections for ", r.PathValue("id"))
			}
		}
		writeJSON(w, 200, result)
		return nil
	})
}

func (s control) registerOrganization(mux *http.ServeMux) {
	for _, route := range []string{"POST /api/v1/users", "PATCH /api/v1/users/{id}", "POST /api/v1/users/{id}/password", "DELETE /api/v1/users/{id}", "PATCH /api/v1/users/{id}/token-limit", "PATCH /api/v1/departments/{id}/token-limit"} {
		mux.HandleFunc(route, s.change("admin:users", false, changeAccount))
	}
	mux.HandleFunc("PUT /api/v1/users/{id}/roles", s.change("", true, changeAccount))
	for _, route := range []string{"POST /api/v1/departments", "PATCH /api/v1/departments/{id}", "DELETE /api/v1/departments/{id}"} {
		mux.HandleFunc(route, s.change("admin:users", false, changeDepartment))
	}
	for _, route := range []string{"POST /api/v1/roles", "PATCH /api/v1/roles/{id}", "DELETE /api/v1/roles/{id}"} {
		mux.HandleFunc(route, s.change("", true, changeRole))
	}
}

func sameID(a, b *string) bool { return a == nil && b == nil || a != nil && b != nil && *a == *b }

func changeDepartment(ctx context.Context, tx *sql.Tx, r *http.Request, a *accessClaims, f fields) (any, error) {
	list, err := departments(ctx, tx, a.Organization)
	if err != nil {
		return nil, err
	}
	byID := map[string]department{}
	for _, d := range list {
		byID[d.ID] = d
	}
	id := r.PathValue("id")
	d, found := byID[id]
	now := time.Now().UnixMilli()
	if r.Method == "POST" {
		d = department{ID: uuid.NewString(), OrgID: a.Organization, CreatedAt: now}
	} else if !found {
		return nil, problem(404, "Unknown department_id")
	}
	if found {
		if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM users WHERE org_id=? AND department_id=? AND deleted_at IS NULL", a.Organization, id).Scan(&d.UserCount); err != nil {
			return nil, err
		}
	}
	if r.Method == "DELETE" {
		for _, item := range list {
			if sameID(item.Parent, &id) {
				return nil, problem(409, "Department has child departments")
			}
		}
		if d.UserCount > 0 {
			return nil, problem(409, "Department still has assigned users")
		}
		_, err := tx.ExecContext(ctx, "DELETE FROM departments WHERE id=?", id)
		return map[string]bool{"ok": true}, err
	}
	name, hasName := f.str("name")
	if hasName || !found {
		d.Name = strings.TrimSpace(name)
		if d.Name == "" {
			if found {
				return nil, problem(400, "Department name cannot be empty")
			}
			return nil, problem(400, "Missing department name")
		}
	}
	parent, hasParent := f.nullableID("parent_id")
	if hasParent {
		if parent != nil {
			if *parent == d.ID {
				return nil, problem(400, "Department cannot be its own parent")
			}
			if _, ok := byID[*parent]; !ok {
				return nil, problem(400, "Unknown parent department")
			}
			seen := map[string]bool{d.ID: true}
			for p := parent; p != nil; p = byID[*p].Parent {
				if seen[*p] {
					return nil, problem(400, "Department cannot be moved under its descendant")
				}
				seen[*p] = true
			}
		}
		d.Parent = parent
	}
	for _, item := range list {
		if item.ID != d.ID && item.Name == d.Name && sameID(item.Parent, d.Parent) {
			return nil, problem(409, "Department name already exists under the same parent")
		}
	}
	d.UpdatedAt = now
	if found {
		if !hasName && !hasParent {
			return nil, problem(400, "Missing department update fields")
		}
		_, err = tx.ExecContext(ctx, "UPDATE departments SET name=?,parent_id=?,updated_at=? WHERE id=?", d.Name, d.Parent, now, id)
	} else {
		_, err = tx.ExecContext(ctx, "INSERT INTO departments (id,org_id,name,parent_id,created_at,updated_at) VALUES (?,?,?,?,?,?)", d.ID, d.OrgID, d.Name, d.Parent, now, now)
	}
	return map[string]any{"department": d}, err
}

func validPermissions(perms []string, creating bool) ([]string, error) {
	raw, err := schemas.ReadFile("schema/permissions.json")
	if err != nil {
		return nil, err
	}
	var catalog []struct{ Code string }
	if err := json.Unmarshal(raw, &catalog); err != nil {
		return nil, err
	}
	for _, p := range perms {
		if !slices.ContainsFunc(catalog, func(item struct{ Code string }) bool { return item.Code == p }) {
			return nil, problem(400, "Unknown permission: "+p)
		}
	}
	if slices.Contains(perms, "admin:roles") {
		if creating {
			return nil, problem(400, "The protected role-management permission cannot be assigned to a custom role")
		}
		return nil, problem(400, "The protected role-management permission is reserved for system administrators")
	}
	if slices.Contains(perms, "ragflow:manage") && !slices.Contains(perms, "ragflow:read") {
		perms = append(perms, "ragflow:read")
	}
	slices.Sort(perms)
	return perms, nil
}

func changeRole(ctx context.Context, tx *sql.Tx, r *http.Request, a *accessClaims, f fields) (any, error) {
	roles, err := roleDefinitions(ctx, tx, a.Organization)
	if err != nil {
		return nil, err
	}
	id := r.PathValue("id")
	now := time.Now().UnixMilli()
	creating := r.Method == "POST"
	v := roleDefinition{role: role{ID: uuid.NewString()}, OrgID: a.Organization, CreatedAt: now, Permissions: []string{}}
	if !creating {
		index := slices.IndexFunc(roles, func(item roleDefinition) bool { return item.ID == id })
		if index < 0 {
			return nil, problem(404, "Unknown role_id")
		}
		v = roles[index]
	}
	if r.Method == "DELETE" {
		if v.Builtin {
			return nil, problem(409, "Built-in roles cannot be deleted")
		}
		if v.AssignedCount > 0 {
			return nil, problem(409, "Role still has assigned users")
		}
		_, err := tx.ExecContext(ctx, "DELETE FROM roles WHERE id=?", id)
		return map[string]bool{"ok": true}, err
	}
	if v.SystemKey != nil && *v.SystemKey == "admin" {
		return nil, problem(409, "The system administrator role is protected")
	}
	if name, ok := f.str("name"); ok || creating {
		name = strings.TrimSpace(name)
		if creating && name == "" {
			return nil, problem(400, "Missing role name")
		}
		if v.Builtin && name != "" && name != v.Name {
			return nil, problem(409, "Built-in roles cannot be renamed")
		}
		if name != "" && slices.ContainsFunc(roles, func(item roleDefinition) bool { return item.ID != id && item.Name == name }) {
			return nil, problem(409, "Role name already exists")
		}
		if !v.Builtin {
			v.Name = name
		}
	}
	if desc, ok := f.str("description"); ok {
		v.Description = strings.TrimSpace(desc)
	}
	perms, replace := f.strings("permissions")
	if replace {
		v.Permissions, err = validPermissions(perms, creating)
		if err != nil {
			return nil, err
		}
	}
	v.UpdatedAt = now
	if creating {
		_, err = tx.ExecContext(ctx, "INSERT INTO roles (id,org_id,name,description,is_builtin,created_at,updated_at) VALUES (?,?,?,?,0,?,?)", v.ID, v.OrgID, v.Name, v.Description, now, now)
	} else {
		_, err = tx.ExecContext(ctx, "UPDATE roles SET name=?,description=?,updated_at=? WHERE id=?", v.Name, v.Description, now, id)
	}
	if err != nil {
		return nil, err
	}
	if replace {
		if _, err := tx.ExecContext(ctx, "DELETE FROM role_permissions WHERE role_id=?", v.ID); err != nil {
			return nil, err
		}
		for _, p := range v.Permissions {
			if _, err := tx.ExecContext(ctx, "INSERT INTO role_permissions(role_id,permission) VALUES (?,?)", v.ID, p); err != nil {
				return nil, err
			}
		}
	}
	return map[string]any{"role": v}, nil
}
