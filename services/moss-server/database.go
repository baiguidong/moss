package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"github.com/go-sql-driver/mysql"
	_ "modernc.org/sqlite"
)

func openDatabase(c databaseConfig) (*sql.DB, error) {
	switch c.Driver {
	case "sqlite":
		dsn := c.Filename
		if dsn != ":memory:" {
			path, err := filepath.Abs(dsn)
			if err != nil {
				return nil, err
			}
			if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
				return nil, err
			}
			f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
			if err != nil {
				return nil, err
			}
			if err := f.Chmod(0600); err != nil {
				f.Close()
				return nil, err
			}
			if err := f.Close(); err != nil {
				return nil, err
			}
			u := url.URL{Scheme: "file", Path: path}

			u.RawQuery = "mode=rw&_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=foreign_keys(ON)&_pragma=synchronous(FULL)&_txlock=immediate"
			dsn = u.String()
		}
		db, err := sql.Open("sqlite", dsn)
		if err == nil {
			db.SetMaxOpenConns(1)
		}
		return db, err
	case "mysql":
		cfg := mysql.NewConfig()
		cfg.User = os.Getenv(c.UserEnv)
		cfg.Passwd = os.Getenv(c.PasswordEnv)
		if cfg.User == "" || cfg.Passwd == "" {
			return nil, fmt.Errorf("MySQL requires environment variables %s and %s", c.UserEnv, c.PasswordEnv)
		}
		if c.Host == "" || c.Database == "" || c.Port < 1 || c.Port > 65535 || c.ConnectionLimit < 1 || c.ConnectionLimit > 100 || c.ConnectTimeoutMs < 100 || c.ConnectTimeoutMs > 60000 {
			return nil, errors.New("invalid MySQL configuration")
		}
		cfg.DBName = c.Database
		cfg.Net = "tcp"
		cfg.Addr = net.JoinHostPort(c.Host, strconv.Itoa(c.Port))
		cfg.Timeout = time.Duration(c.ConnectTimeoutMs) * time.Millisecond
		if err := cfg.Apply(mysql.Charset("utf8mb4", "")); err != nil {
			return nil, err
		}
		cfg.Params = map[string]string{"collation_connection": "'utf8mb4_0900_bin'", "transaction_isolation": "'READ-COMMITTED'", "sql_mode": "'STRICT_TRANS_TABLES,ONLY_FULL_GROUP_BY,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION,NO_BACKSLASH_ESCAPES'"}
		connector, err := mysql.NewConnector(cfg)
		if err != nil {
			return nil, err
		}
		db := sql.OpenDB(connector)
		db.SetMaxOpenConns(c.ConnectionLimit)
		return db, nil
	default:
		return nil, fmt.Errorf("unknown database driver %q", c.Driver)
	}
}

func checkDatabase(ctx context.Context, db *sql.DB) error {
	var result int
	return db.QueryRowContext(ctx, "SELECT 1").Scan(&result)
}

func beginWrite(ctx context.Context, db *sql.DB, driver string) (*sql.Tx, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	if driver == "mysql" {
		var id int
		if err := tx.QueryRowContext(ctx, "SELECT id FROM model_write_lock WHERE id=1 FOR UPDATE").Scan(&id); err != nil {
			tx.Rollback()
			return nil, err
		}
	}
	return tx, nil
}
