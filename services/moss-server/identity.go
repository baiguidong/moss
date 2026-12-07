package main

import (
	"context"
	"database/sql"
	"slices"
	"strings"
)

type queryer interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

type role struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	SystemKey *string `json:"systemKey"`
	Builtin   bool    `json:"isBuiltin"`
}

type user struct {
	ID                string   `json:"id"`
	OrgID             string   `json:"orgId"`
	Name              string   `json:"name"`
	Email             *string  `json:"email"`
	DepartmentID      *string  `json:"departmentId"`
	Role              string   `json:"role"`
	Status            string   `json:"status"`
	CreatedAt         int64    `json:"createdAt"`
	LastLoginAt       *int64   `json:"lastLoginAt"`
	PasswordUpdatedAt *int64   `json:"passwordUpdatedAt"`
	TokenLimit        *int64   `json:"tokenLimit"`
	RoleIDs           []string `json:"roleIds"`
	Roles             []role   `json:"roles"`
	Scopes            []string `json:"effectiveScopes"`
}

type organization struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	CreatedAt int64  `json:"createdAt"`
}

func identity(ctx context.Context, q queryer, id, orgID string) (user, organization, error) {
	var u user
	var org organization
	err := q.QueryRowContext(ctx, `SELECT u.id,u.org_id,u.name,u.email,u.department_id,u.role,u.status,u.created_at,u.last_login_at,u.password_updated_at,u.token_limit,o.id,o.name,o.created_at
 FROM users u JOIN organizations o ON o.id=u.org_id WHERE u.id=? AND u.org_id=? AND u.deleted_at IS NULL`, id, orgID).Scan(&u.ID, &u.OrgID, &u.Name, &u.Email, &u.DepartmentID, &u.Role, &u.Status, &u.CreatedAt, &u.LastLoginAt, &u.PasswordUpdatedAt, &u.TokenLimit, &org.ID, &org.Name, &org.CreatedAt)
	if err != nil {
		return u, org, err
	}
	if u.Email != nil {
		email := strings.ToLower(strings.TrimSpace(*u.Email))
		_, domain, _ := strings.Cut(email, "@")
		if email == "" || domain == "local" || domain == "users.internal.moss" {
			u.Email = nil
		}
	}
	rows, err := q.QueryContext(ctx, `SELECT r.id,r.name,r.system_key,r.is_builtin,p.permission FROM user_roles ur JOIN roles r ON r.id=ur.role_id LEFT JOIN role_permissions p ON p.role_id=r.id WHERE ur.user_id=? ORDER BY r.is_builtin DESC,r.created_at,r.id,p.permission`, id)
	if err != nil {
		return u, org, err
	}
	defer rows.Close()
	u.Roles = []role{}
	u.RoleIDs = []string{}
	u.Scopes = []string{}
	seen := map[string]bool{}
	for rows.Next() {
		var r role
		var permission *string
		if err := rows.Scan(&r.ID, &r.Name, &r.SystemKey, &r.Builtin, &permission); err != nil {
			return u, org, err
		}
		if len(u.RoleIDs) == 0 || u.RoleIDs[len(u.RoleIDs)-1] != r.ID {
			u.Roles = append(u.Roles, r)
			u.RoleIDs = append(u.RoleIDs, r.ID)
		}
		if permission != nil && !seen[*permission] {
			u.Scopes = append(u.Scopes, *permission)
			seen[*permission] = true
		}
	}
	if seen["*"] {
		u.Scopes = []string{"*"}
	} else if seen["ragflow:manage"] && !slices.Contains(u.Scopes, "ragflow:read") {
		u.Scopes = append(u.Scopes, "ragflow:read")
	}
	return u, org, rows.Err()
}
