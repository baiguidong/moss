package main

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"syscall"
	"time"

	_ "modernc.org/sqlite"
)

// Hold an exclusive lock on the state volume for the lifetime of the worker.
// SQLite serializes writes. Per-environment locks also cover Docker side effects.
type runtimeStore struct {
	db           *sql.DB
	lock         *os.File
	mu           sync.Mutex
	installation string
	capacity     int
}

type record map[string]any

func (r record) str(key string) string {
	s, _ := r[key].(string)
	return s
}
func (r record) flag(key string) bool {
	b, _ := r[key].(bool)
	return b
}
func (r record) num(key string) int64 {
	switch n := r[key].(type) {
	case float64:
		return int64(n)
	case int:
		return int64(n)
	case int64:
		return n
	case json.Number:
		v, _ := n.Int64()
		return v
	}
	return 0
}
func (r record) obj(key string) record {
	switch m := r[key].(type) {
	case map[string]any:
		return m
	case record:
		return m
	}
	return nil
}
func (r record) selectFields(keys ...string) record {
	out := record{}
	for _, k := range keys {
		if v, ok := r[k]; ok {
			out[k] = v
		}
	}
	return out
}
func (r record) public() record {
	out := r.selectFields("id", "userId", "orgId", "containerId", "state", "desiredState", "version", "autoUpgrade", "operation", "automationsPaused", "error", "createdAt")
	out["generation"] = r.num("generation")
	return out
}
func token() string {
	var data [32]byte
	if _, err := rand.Read(data[:]); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(data[:])
}
func environmentID(org, user string) string {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	_ = enc.Encode([]string{org, user})
	hash := sha256.Sum256(bytes.TrimSuffix(buf.Bytes(), []byte{'\n'}))
	return "env-" + hex.EncodeToString(hash[:12])
}

func openRuntimeStore(dir string, capacity int) (*runtimeStore, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	lock, err := os.OpenFile(filepath.Join(dir, "worker.lock"), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	if err = syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		lock.Close()
		return nil, errors.New("worker state already in use")
	}
	filename, err := filepath.Abs(filepath.Join(dir, "worker.sqlite"))
	if err != nil {
		lock.Close()
		return nil, err
	}
	dsn := url.URL{Scheme: "file", Path: filename, RawQuery: "_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)"}
	db, err := sql.Open("sqlite", dsn.String())
	if err != nil {
		lock.Close()
		return nil, err
	}
	db.SetMaxOpenConns(1)
	store := &runtimeStore{db: db, lock: lock, capacity: capacity}
	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS environments (id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS snapshots (id TEXT PRIMARY KEY, environment TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS operations (id TEXT PRIMARY KEY, environment TEXT NOT NULL, request_key TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(environment, request_key));`)
	if err == nil {
		_, err = db.Exec("INSERT OR IGNORE INTO settings VALUES('installation',?)", fmt.Sprintf("%x", sha256.Sum256([]byte(token()))))
	}
	if err == nil {
		err = db.QueryRow("SELECT value FROM settings WHERE name='installation'").Scan(&store.installation)
	}
	if err != nil {
		store.close()
		return nil, err
	}
	return store, nil
}
func (s *runtimeStore) close() { s.db.Close(); s.lock.Close() }

type queryRow interface{ QueryRow(string, ...any) *sql.Row }

func oneRecord(q queryRow, query string, args ...any) (record, error) {
	var data []byte
	if err := q.QueryRow(query, args...).Scan(&data); err != nil {
		return nil, err
	}
	var r record
	err := json.Unmarshal(data, &r)
	return r, err
}
func (s *runtimeStore) get(id string) (record, error) {
	return oneRecord(s.db, "SELECT data FROM environments WHERE id=?", id)
}
func (s *runtimeStore) records(query string, args ...any) ([]record, error) {
	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []record{}
	for rows.Next() {
		var data []byte
		var r record
		if err = rows.Scan(&data); err != nil {
			return nil, err
		}
		if err = json.Unmarshal(data, &r); err != nil {
			return nil, err
		}
		result = append(result, r)
	}
	return result, rows.Err()
}
func (s *runtimeStore) ensure(org, user string) (record, error) {
	if user == "" {
		return nil, errors.New("missing user identity")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	id := environmentID(org, user)
	r, err := s.get(id)
	if !errors.Is(err, sql.ErrNoRows) {
		return r, err
	}
	var n int
	if err = s.db.QueryRow("SELECT count(*) FROM environments").Scan(&n); err != nil {
		return nil, err
	}
	if n >= s.capacity {
		return nil, errors.New("云电脑数量已达到节点配额")
	}
	r = record{
		"id":           id,
		"userId":       user,
		"orgId":        org,
		"controlToken": token(),
		"createdAt":    time.Now().UnixMilli(),
		"state":        "creating",
		"desiredState": "running",
		"containerId":  nil,
	}
	data, err := json.Marshal(r)
	if err != nil {
		return nil, err
	}
	_, err = s.db.Exec("INSERT INTO environments(id,data) VALUES(?,?)", id, string(data))
	return r, err
}
func (s *runtimeStore) patch(id string, fields record) (record, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	r, err := patchEnvironment(tx, id, fields)
	if err != nil {
		return nil, err
	}
	return r, tx.Commit()
}
func patchEnvironment(tx *sql.Tx, id string, fields record) (record, error) {
	r, err := oneRecord(tx, "SELECT data FROM environments WHERE id=?", id)
	if err != nil {
		return nil, err
	}
	for k, v := range fields {
		r[k] = v
	}
	data, err := json.Marshal(r)
	if err != nil {
		return nil, err
	}
	_, err = tx.Exec("UPDATE environments SET data=? WHERE id=?", string(data), id)
	return r, err
}

func stateRoot() string { return envString("MOSS_CLOUD_STATE", "/state") }
