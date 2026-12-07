package main

import (
	"context"
	"database/sql"
	"errors"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

func countRows(ctx context.Context, tx *sql.Tx, query string, args ...any) (int, error) {
	var count int
	err := tx.QueryRowContext(ctx, query, args...).Scan(&count)
	return count, err
}

func checkName(ctx context.Context, tx *sql.Tx, name, id string) error {
	n, err := countRows(ctx, tx, "SELECT COUNT(*) FROM users WHERE name=? AND id<>? AND deleted_at IS NULL", name, id)
	if err != nil {
		return err
	}
	if n > 0 {
		return problem(409, "Username already exists")
	}
	return nil
}

func userRoles(ctx context.Context, tx *sql.Tx, a *accessClaims, u *user, f fields, creating, force bool) ([]roleDefinition, bool, error) {
	all, err := roleDefinitions(ctx, tx, a.Organization)
	if err != nil {
		return nil, false, err
	}
	ids, useIDs := f.strings("role_ids")
	key, legacy := f.str("role")
	replace := creating || force || legacy || useIDs
	if useIDs || force {
		if len(ids) == 0 {
			return nil, false, problem(400, "At least one role is required")
		}
	} else if replace {
		key = strings.TrimSpace(key)
		if key == "" {
			key = "user"
		}
		if key != "admin" && key != "dept_admin" && key != "user" {
			return nil, false, problem(400, "Unsupported role: "+key)
		}
		i := slices.IndexFunc(all, func(role roleDefinition) bool { return role.SystemKey != nil && *role.SystemKey == key })
		if i < 0 {
			return nil, false, problem(500, "Built-in role is missing: "+key)
		}
		ids = []string{all[i].ID}
	} else {
		ids = u.RoleIDs
	}
	selected := []roleDefinition{}
	for _, id := range ids {
		i := slices.IndexFunc(all, func(role roleDefinition) bool { return role.ID == id })
		if i < 0 {
			return nil, false, problem(400, "Unknown role_id: "+id)
		}
		selected = append(selected, all[i])
	}
	if replace {
		if !isAdmin(a) && (len(selected) != 1 || selected[0].SystemKey == nil || *selected[0].SystemKey != "user") {
			return nil, false, problem(403, "Only system administrators can assign roles")
		}
		u.Role = "user"
		for _, role := range selected {
			if role.SystemKey == nil {
				continue
			}
			if *role.SystemKey == "admin" {
				u.Role = "admin"
				break
			}
			if *role.SystemKey == "dept_admin" {
				u.Role = "dept_admin"
			}
		}
	}
	return selected, replace, nil
}

func visibleUser(visible map[string]bool, dep *string) bool {
	return visible == nil || dep != nil && visible[*dep]
}
func checkTarget(a *accessClaims, visible map[string]bool, u user) error {
	if isAdmin(a) {
		return nil
	}
	if u.Role != "user" {
		return problem(403, "Department admin can only manage user role accounts")
	}
	if !visibleUser(visible, u.DepartmentID) {
		return problem(403, "Target department is outside your managed scope")
	}
	return nil
}

func hasAdminRole(u user) bool {
	return slices.ContainsFunc(u.Roles, func(item role) bool { return item.SystemKey != nil && *item.SystemKey == "admin" })
}

func protectAdmin(ctx context.Context, tx *sql.Tx, u user, message string) error {
	if !hasAdminRole(u) {
		return nil
	}
	n, err := countRows(ctx, tx, `SELECT COUNT(*) FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE u.org_id=? AND u.deleted_at IS NULL AND u.status='active' AND r.system_key='admin'`, u.OrgID)
	if err != nil {
		return err
	}
	if n <= 1 {
		return problem(409, message)
	}
	return nil
}

func deleteAccount(ctx context.Context, tx *sql.Tx, a *accessClaims, u user, visible map[string]bool) (any, error) {
	if err := checkTarget(a, visible, u); err != nil {
		return nil, err
	}
	if u.ID == a.Subject {
		return nil, problem(409, "不能删除当前登录用户")
	}
	if u.Status == "active" {
		if err := protectAdmin(ctx, tx, u, "至少需要保留一名启用的系统管理员"); err != nil {
			return nil, err
		}
	}
	now := time.Now().UnixMilli()
	if _, err := tx.ExecContext(ctx, "UPDATE users SET deleted_at=?,status='disabled',email=?,department_id=NULL,password_hash=NULL,password_updated_at=? WHERE id=? AND org_id=? AND deleted_at IS NULL", now, u.ID+"@users.internal.moss", now, u.ID, u.OrgID); err != nil {
		return nil, err
	}
	for _, query := range []string{
		"DELETE FROM oauth_authorization_codes WHERE user_id=? AND org_id=?",
		"DELETE FROM oauth_refresh_tokens WHERE user_id=? AND org_id=?",
		"UPDATE cron_tasks SET enabled=0 WHERE user_id=? AND org_id=?",
	} {
		if _, err := tx.ExecContext(ctx, query, u.ID, u.OrgID); err != nil {
			return nil, err
		}
	}
	for _, query := range []string{"DELETE FROM oauth_identities WHERE user_id=?", "DELETE FROM user_roles WHERE user_id=?"} {
		if _, err := tx.ExecContext(ctx, query, u.ID); err != nil {
			return nil, err
		}
	}
	_, err := tx.ExecContext(ctx, "UPDATE sessions SET status='terminated',desired_state='terminated',ended_at=COALESCE(ended_at,?) WHERE user_id=? AND org_id=?", now, u.ID, u.OrgID)
	return map[string]bool{"ok": true}, err
}

func tokenLimit(f fields) any {
	raw := string(f["tokenLimit"])
	if raw == "" || raw == "null" {
		return nil
	}
	if raw == "true" {
		return 1
	}
	if raw == "false" {
		return 0
	}
	if s, ok := f.str("tokenLimit"); ok {
		raw = strings.TrimSpace(s)
		if raw == "" {
			return 0
		}
	}
	n, err := strconv.ParseFloat(raw, 64)
	if err != nil || math.IsNaN(n) || math.IsInf(n, 0) {
		return nil
	}
	return n
}

func changeAccount(ctx context.Context, tx *sql.Tx, r *http.Request, a *accessClaims, f fields) (any, error) {
	id := r.PathValue("id")
	tree, err := departments(ctx, tx, a.Organization)
	if err != nil {
		return nil, err
	}
	if strings.HasPrefix(r.URL.Path, "/api/v1/departments/") {
		if !slices.ContainsFunc(tree, func(d department) bool { return d.ID == id }) {
			return nil, problem(404, "Unknown department_id")
		}
		_, err := tx.ExecContext(ctx, "UPDATE departments SET token_limit=? WHERE id=?", tokenLimit(f), id)
		return map[string]bool{"ok": true}, err
	}
	actor, _, err := identity(ctx, tx, a.Subject, a.Organization)
	if errors.Is(err, sql.ErrNoRows) || err == nil && actor.Status != "active" {
		return nil, problem(403, "Current user is not allowed to manage users")
	}
	if err != nil {
		return nil, err
	}
	if r.Method == "DELETE" {
		if !hasScope(actor.Scopes, "admin:users") {
			return nil, problem(403, "Missing current scope: admin:users")
		}
		current := *a
		current.Role = actor.Role
		current.SystemRoles = nil
		for _, role := range actor.Roles {
			if role.SystemKey != nil {
				current.SystemRoles = append(current.SystemRoles, *role.SystemKey)
			}
		}
		a = &current
	}
	visible := visibleDepartments(tree, actor, a)
	creating := id == ""
	u := user{ID: uuid.NewString(), OrgID: a.Organization, Status: "active"}
	if !creating {
		u, _, err = identity(ctx, tx, id, a.Organization)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, problem(404, "Unknown user_id")
		}
		if err != nil {
			return nil, err
		}
	}
	if r.Method == "DELETE" || strings.HasSuffix(r.URL.Path, "/password") || strings.HasSuffix(r.URL.Path, "/token-limit") {
		password, _ := f.str("password")
		if strings.HasSuffix(r.URL.Path, "/password") && password == "" {
			return nil, problem(400, "Missing password")
		}
		if !visibleUser(visible, u.DepartmentID) {
			return nil, problem(403, "You cannot manage this user")
		}
		switch {
		case r.Method == "DELETE":
			return deleteAccount(ctx, tx, a, u, visible)
		case strings.HasSuffix(r.URL.Path, "/password"):
			hash, err := hashPassword(password)
			if err != nil {
				return nil, err
			}
			_, err = tx.ExecContext(ctx, "UPDATE users SET password_hash=?,password_updated_at=? WHERE id=?", hash, time.Now().UnixMilli(), id)
			return map[string]bool{"ok": true}, err
		default:
			_, err := tx.ExecContext(ctx, "UPDATE users SET token_limit=? WHERE id=?", tokenLimit(f), id)
			return map[string]bool{"ok": true}, err
		}
	}
	if r.Method == "PUT" {
		f = fields{"role_ids": f["role_ids"]}
	}
	return saveAccount(ctx, tx, a, f, u, tree, visible, creating, r.Method == "PUT")
}

func saveAccount(ctx context.Context, tx *sql.Tx, a *accessClaims, f fields, u user, tree []department, visible map[string]bool, creating, forceRoles bool) (any, error) {
	old := u
	name, hasName := f.str("name")
	password, _ := f.str("password")
	if creating || hasName {
		u.Name = strings.TrimSpace(name)
		if creating && (u.Name == "" || password == "") {
			return nil, problem(400, "Missing name or password")
		}
		if u.Name == "" {
			return nil, problem(400, "Name cannot be empty")
		}
		if !creating {
			if err := checkName(ctx, tx, u.Name, u.ID); err != nil {
				return nil, err
			}
		}
	}
	roles, replace, err := userRoles(ctx, tx, a, &u, f, creating, forceRoles)
	if err != nil {
		return nil, err
	}
	dep, hasDep := f.nullableID("department_id")
	if hasDep {
		u.DepartmentID = dep
	}
	requiresDepartment := u.Role != "admin" && slices.ContainsFunc(roles, func(item roleDefinition) bool { return slices.Contains(item.Permissions, "admin:users") })
	if creating && requiresDepartment && u.DepartmentID == nil {
		return nil, problem(400, "Department admin must be assigned to a department")
	}
	if dep != nil && !slices.ContainsFunc(tree, func(d department) bool { return d.ID == *dep }) {
		return nil, problem(400, "Unknown department_id")
	}
	status, hasStatus := f.str("status")
	if hasStatus && !creating {
		u.Status = strings.TrimSpace(status)
		if u.Status != "active" && u.Status != "disabled" {
			return nil, problem(400, "Unsupported status: "+u.Status)
		}
	}
	if requiresDepartment && u.DepartmentID == nil {
		return nil, problem(400, "Department admin must be assigned to a department")
	}
	if !creating && !visibleUser(visible, old.DepartmentID) {
		return nil, problem(403, "You cannot manage this user")
	}
	if err := checkTarget(a, visible, u); err != nil {
		return nil, err
	}
	now := time.Now().UnixMilli()
	if creating {
		email := strings.TrimSpace(stringField(f, "email"))
		if email != "" {
			n, err := countRows(ctx, tx, "SELECT COUNT(*) FROM users WHERE email=? AND deleted_at IS NULL", email)
			if err != nil {
				return nil, err
			}
			if n > 0 {
				return nil, problem(409, "User email already exists")
			}
		} else {
			email = u.ID + "@users.internal.moss"
		}
		if err := checkName(ctx, tx, u.Name, u.ID); err != nil {
			return nil, err
		}
		hash, err := hashPassword(password)
		if err != nil {
			return nil, err
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO users(id,org_id,email,name,department_id,role,status,password_hash,password_updated_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)", u.ID, u.OrgID, email, u.Name, u.DepartmentID, u.Role, u.Status, hash, now, now); err != nil {
			return nil, err
		}
	} else {
		if !hasName && !replace && !hasStatus && !hasDep {
			return nil, problem(400, "Missing user update fields")
		}
		if (hasStatus && u.Status == "disabled") || !slices.ContainsFunc(roles, func(v roleDefinition) bool { return v.SystemKey != nil && *v.SystemKey == "admin" }) {
			if err := protectAdmin(ctx, tx, old, "At least one active system administrator is required"); err != nil {
				return nil, err
			}
		}
		if _, err := tx.ExecContext(ctx, "UPDATE users SET name=?,department_id=?,role=?,status=? WHERE id=?", u.Name, u.DepartmentID, u.Role, u.Status, u.ID); err != nil {
			return nil, err
		}
	}
	if replace {
		if _, err := tx.ExecContext(ctx, "DELETE FROM user_roles WHERE user_id=?", u.ID); err != nil {
			return nil, err
		}
		for _, v := range roles {
			if _, err := tx.ExecContext(ctx, "INSERT INTO user_roles (user_id,role_id,created_at) VALUES (?,?,?)", u.ID, v.ID, now); err != nil {
				return nil, err
			}
		}
	}
	result, _, err := identity(ctx, tx, u.ID, u.OrgID)
	return map[string]any{"user": result}, err
}
