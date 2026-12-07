package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"golang.org/x/crypto/scrypt"
)

type bootstrapConfig struct{ Username, Email, Password string }

var invalidEmailChars = regexp.MustCompile("[^a-z0-9._-]+")

func bootstrap(ctx context.Context, db *sql.DB, c config) error {
	tx, err := beginWrite(ctx, db, c.Database.Driver)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var initialized, admins int
	if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM server_config WHERE `key`='jwt_secret'").Scan(&initialized); err != nil {
		return err
	}
	if initialized > 0 {
		if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM users WHERE role='admin' AND deleted_at IS NULL").Scan(&admins); err != nil {
			return err
		}
		if admins > 0 {
			return tx.Commit()
		}
	}
	name := strings.TrimSpace(c.BootstrapAdmin.Username)
	if name == "" {
		name = "admin"
	}
	email := strings.TrimSpace(c.BootstrapAdmin.Email)
	if email == "" {
		part := strings.Trim(invalidEmailChars.ReplaceAllString(strings.ToLower(name), "-"), "-")
		if part == "" {
			part = "admin"
		}
		email = part + "@local"
	}
	var existing int
	if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM users WHERE deleted_at IS NULL AND (name=? OR email=?)", name, email).Scan(&existing); err != nil {
		return err
	}
	if existing > 0 {
		return tx.Commit()
	}
	password := c.BootstrapAdmin.Password
	if password == "" {
		password = "password"
	}
	passwordHash, err := hashPassword(password)
	if err != nil {
		return err
	}
	var org string
	err = tx.QueryRowContext(ctx, "SELECT id FROM organizations ORDER BY created_at LIMIT 1").Scan(&org)
	now := time.Now().UnixMilli()
	if errors.Is(err, sql.ErrNoRows) {
		org = uuid.NewString()
		_, err = tx.ExecContext(ctx, "INSERT INTO organizations (id,name,created_at) VALUES (?,?,?)", org, "Default Organization", now)
	}
	if err != nil {
		return err
	}
	id := uuid.NewString()
	_, err = tx.ExecContext(ctx, `INSERT INTO users (id,org_id,email,name,role,status,password_hash,password_updated_at,created_at) VALUES (?,?,?,?,'admin','active',?,?,?)`, id, org, email, name, passwordHash, now, now)
	if err != nil {
		return err
	}
	data, err := schemas.ReadFile("schema/roles.json")
	if err != nil {
		return err
	}
	var roles []struct {
		Key, Name, Description string
		Permissions            []string
	}
	if err = json.Unmarshal(data, &roles); err != nil {
		return err
	}
	for _, role := range roles {
		var roleID string
		err := tx.QueryRowContext(ctx, "SELECT id FROM roles WHERE org_id=? AND system_key=?", org, role.Key).Scan(&roleID)
		if errors.Is(err, sql.ErrNoRows) {
			roleID = uuid.NewString()
			if _, err := tx.ExecContext(ctx, "INSERT INTO roles (id,org_id,system_key,name,description,is_builtin,created_at,updated_at) VALUES (?,?,?,?,?,1,?,?)", roleID, org, role.Key, role.Name, role.Description, now, now); err != nil {
				return err
			}
		} else if err != nil {
			return err
		} else if role.Key != "admin" {
			continue
		} else {
			if _, err := tx.ExecContext(ctx, "DELETE FROM role_permissions WHERE role_id=?", roleID); err != nil {
				return err
			}
		}
		for _, permission := range role.Permissions {
			if _, err := tx.ExecContext(ctx, "INSERT INTO role_permissions (role_id,permission) VALUES (?,?)", roleID, permission); err != nil {
				return err
			}
		}
		if role.Key == "admin" {
			if _, err := tx.ExecContext(ctx, "INSERT INTO user_roles (user_id,role_id,created_at) VALUES (?,?,?)", id, roleID, now); err != nil {
				return err
			}
		}
	}
	if initialized == 0 {
		secret := make([]byte, 32)
		rand.Read(secret)
		if _, err := tx.ExecContext(ctx, "INSERT INTO server_config (`key`,value) VALUES ('issuer','moss-server'),('jwt_secret',?)", base64.RawURLEncoding.EncodeToString(secret)); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func hashPassword(password string) (string, error) {
	raw := make([]byte, 16)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	salt := hex.EncodeToString(raw)
	key, err := scrypt.Key([]byte(password), []byte(salt), 16384, 8, 1, 64)
	if err != nil {
		return "", err
	}
	return "scrypt$" + salt + "$" + hex.EncodeToString(key), nil
}
