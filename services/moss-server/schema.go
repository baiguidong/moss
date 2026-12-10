package main

import (
	"context"
	"database/sql"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"
)

//go:generate bun ../../scripts/generate-server-shared-assets.ts
//go:embed schema/*.json
var schemas embed.FS

// The two dialect files own the ordered migrations. Through is the last
// source schema version that needs to execute the group.
const currentSchemaVersion = 15

type migrationStep struct {
	SQL           string
	Timezone      bool
	MissingColumn string
}
type migrationGroup struct {
	Through int
	Steps   []migrationStep
}

func zoneName() string {
	if zone := os.Getenv("TZ"); zone != "" {
		return zone
	}
	if link, err := filepath.EvalSymlinks("/etc/localtime"); err == nil {
		if _, zone, ok := strings.Cut(link, "/zoneinfo/"); ok {
			return zone
		}
	}
	if zone, err := os.ReadFile("/etc/timezone"); err == nil {
		return strings.TrimSpace(string(zone))
	}
	return "UTC"
}

func columnExists(ctx context.Context, conn *sql.Conn, driver, column string) (bool, error) {
	table, name, _ := strings.Cut(column, ".")
	if driver == "mysql" {
		var count int
		err := conn.QueryRowContext(ctx, "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? AND column_name=?", table, name).Scan(&count)
		return count > 0, err
	}
	var count int
	err := conn.QueryRowContext(ctx, "SELECT COUNT(*) FROM pragma_table_info(?) WHERE name=?", table, name).Scan(&count)
	return count > 0, err
}

func applySchema(ctx context.Context, conn *sql.Conn, driver string) error {
	tableQuery := "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
	if driver == "mysql" {
		tableQuery = "SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE()"
	}
	rows, err := conn.QueryContext(ctx, tableQuery)
	if err != nil {
		return err
	}
	known, nonempty := false, false
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			rows.Close()
			return err
		}
		nonempty = true
		if name == "model_schema" {
			known = true
		}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()
	if nonempty && !known {
		return errors.New("database contains an unsupported schema")
	}
	if _, err := conn.ExecContext(ctx, "CREATE TABLE IF NOT EXISTS model_schema (id INTEGER PRIMARY KEY, version INTEGER NOT NULL)"); err != nil {
		return err
	}
	var previous int
	err = conn.QueryRowContext(ctx, "SELECT version FROM model_schema WHERE id=1").Scan(&previous)
	if errors.Is(err, sql.ErrNoRows) {
		_, err = conn.ExecContext(ctx, "INSERT INTO model_schema (id,version) VALUES (1,0)")
	}
	if err != nil {
		return err
	}
	if previous == currentSchemaVersion {
		return nil
	}
	if previous < 0 || previous > currentSchemaVersion {
		return fmt.Errorf("unsupported database schema version %d", previous)
	}
	if previous == 0 {
		if _, err := conn.ExecContext(ctx, "CREATE TABLE IF NOT EXISTS model_write_lock (id INTEGER PRIMARY KEY)"); err != nil {
			return err
		}
		insert := "INSERT OR IGNORE INTO model_write_lock VALUES (1)"
		if driver == "mysql" {
			insert = "INSERT INTO model_write_lock VALUES (1) ON DUPLICATE KEY UPDATE id=id"
		}
		if _, err := conn.ExecContext(ctx, insert); err != nil {
			return err
		}
	}
	raw, err := schemas.ReadFile("schema/" + driver + ".json")
	if err != nil {
		return err
	}
	var groups []migrationGroup
	if err = json.Unmarshal(raw, &groups); err != nil {
		return err
	}
	for _, group := range groups {
		if previous > group.Through {
			continue
		}
		// A multi-statement table rebuild tests the original column set once.
		present := map[string]bool{}
		for _, step := range group.Steps {
			if col := step.MissingColumn; col != "" {
				if _, cached := present[col]; !cached {
					exists, err := columnExists(ctx, conn, driver, col)
					if err != nil {
						return err
					}
					present[col] = exists
				}
				if present[col] {
					continue
				}
			}
			var args []any
			if step.Timezone {
				args = []any{zoneName()}
			}
			if _, err := conn.ExecContext(ctx, step.SQL, args...); err != nil {
				var mysqlErr *mysql.MySQLError
				if errors.As(err, &mysqlErr) && mysqlErr.Number == 1061 && strings.HasPrefix(step.SQL, "CREATE INDEX") {
					continue
				}
				return err
			}
		}
	}
	_, err = conn.ExecContext(ctx, "UPDATE model_schema SET version=? WHERE id=1", currentSchemaVersion)
	return err
}
func initializeSchema(ctx context.Context, db *sql.DB, driver string) error {
	conn, err := db.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	if driver == "mysql" {
		var acquired int
		if err := conn.QueryRowContext(ctx, "SELECT GET_LOCK(SHA2(CONCAT(DATABASE(), ':moss-schema'),256),30)").Scan(&acquired); err != nil {
			return err
		}
		if acquired != 1 {
			return errors.New("timed out waiting for database initialization")
		}
		defer func() {
			cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			var released int
			_ = conn.QueryRowContext(cleanup, "SELECT RELEASE_LOCK(SHA2(CONCAT(DATABASE(), ':moss-schema'),256))").Scan(&released)
		}()
		return applySchema(ctx, conn, driver)
	}
	if _, err := conn.ExecContext(ctx, "BEGIN EXCLUSIVE"); err != nil {
		return err
	}
	defer conn.ExecContext(context.Background(), "ROLLBACK")
	if err := applySchema(ctx, conn, driver); err != nil {
		return err
	}
	_, err = conn.ExecContext(ctx, "COMMIT")
	return err
}
