package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

func TestSchemaUpgrades(t *testing.T) {
	verifyHistoricalSchemas(t, "sqlite", func(t *testing.T, version int) databaseConfig {
		return databaseConfig{Driver: "sqlite", Filename: filepath.Join(t.TempDir(), "server.db")}
	})
}

// Each version uses a different, empty database in the disposable MySQL container.
func TestMySQLSchemaUpgrades(t *testing.T) {
	host := os.Getenv("MOSS_PARITY_MYSQL_HOST")
	if host == "" {
		t.Skip("requires isolated MySQL fixtures")
	}
	verifyHistoricalSchemas(t, "mysql", func(t *testing.T, version int) databaseConfig {
		return databaseConfig{Driver: "mysql", Host: host, Port: 3306, Database: fmt.Sprintf("moss_upgrade_v%d", version), UserEnv: "MOSS_PARITY_MYSQL_USER", PasswordEnv: "MOSS_PARITY_MYSQL_PASSWORD", ConnectionLimit: 4, ConnectTimeoutMs: 10000}
	})
}

func verifyHistoricalSchemas(t *testing.T, driver string, fixture func(*testing.T, int) databaseConfig) {
	t.Helper()
	ctx := context.Background()
	raw, err := schemas.ReadFile("schema/" + driver + ".json")
	if err != nil {
		t.Fatal(err)
	}
	var groups []migrationGroup
	if err := json.Unmarshal(raw, &groups); err != nil {
		t.Fatal(err)
	}
	for previous := 1; previous < currentSchemaVersion; previous++ {
		t.Run(fmt.Sprint(previous), func(t *testing.T) {
			db, err := openDatabase(fixture(t, previous))
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			// Construct the old schema itself, including old unique keys and missing columns.
			mustExec := func(sql string, args ...any) {
				t.Helper()
				if _, err := db.Exec(sql, args...); err != nil {
					t.Fatal(err)
				}
			}
			mustExec("CREATE TABLE model_schema(id INTEGER PRIMARY KEY,version INTEGER NOT NULL)")
			mustExec("INSERT INTO model_schema VALUES(1,?)", previous)
			mustExec("CREATE TABLE model_write_lock(id INTEGER PRIMARY KEY)")
			mustExec("INSERT INTO model_write_lock VALUES(1)")
			for _, group := range groups {
				if group.Through >= previous {
					continue
				}
				for _, step := range group.Steps {
					if step.Timezone {
						mustExec(step.SQL, "UTC")
					} else {
						mustExec(step.SQL)
					}
				}
			}
			mustExec("INSERT INTO organizations (id,name,created_at) VALUES ('old-org','existing organization',1)")
			if previous >= 10 {
				mustExec("INSERT INTO server_apps (id,org_id,product,release_json,state) VALUES ('installed','old-org','product','{}','published')")
			}
			for i := 0; i < 2; i++ {
				if err := initializeSchema(ctx, db, driver); err != nil {
					t.Fatal(err)
				}
			}
			var version int
			if err := db.QueryRow("SELECT version FROM model_schema WHERE id=1").Scan(&version); err != nil || version != currentSchemaVersion {
				t.Fatalf("schema %d: %v", version, err)
			}
			check := func(sql, want string) {
				t.Helper()
				var got string
				if err := db.QueryRow(sql).Scan(&got); err != nil || got != want {
					t.Fatalf("got %q want %q: %v", got, want, err)
				}
			}
			check("SELECT name FROM organizations WHERE id='old-org'", "existing organization")
			if previous >= 10 {
				check("SELECT instance_name FROM server_apps WHERE id='installed'", "")
			}
		})
	}
}

func TestDatabaseOwnerHandoff(t *testing.T) {
	ctx := context.Background()
	root := t.TempDir()
	release, err := acquireOwner(ctx, root, func() { t.Error("lost fresh lock") })
	if err != nil {
		t.Fatal(err)
	}
	if second, err := acquireOwner(ctx, root, func() {}); err == nil {
		second()
		t.Fatal("two owners acquired lock")
	}
	release()
	release, err = acquireOwner(ctx, root, func() {})
	if err != nil {
		t.Fatal(err)
	}
	release()
}

func TestClosedDatabaseReadiness(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	db.Close()
	if err := checkDatabase(context.Background(), db); err == nil {
		t.Fatal("closed database was ready")
	}
}
