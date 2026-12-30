package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

// Only shellRecord is durable. Never serialize a command line or environment.
type shellRecord struct {
	Session     string `json:"sessionId"`
	Agent       string `json:"agentId"`
	ID          string `json:"id"`
	Request     string `json:"requestId"`
	Instance    string `json:"instanceId"`
	Version     uint64 `json:"version"`
	Description string `json:"description"`
	Background  bool   `json:"isBackgrounded"`
	Monitor     bool   `json:"monitor,omitempty"`
	Fingerprint string `json:"fingerprint"`
	Resource    string `json:"resource,omitempty"`
	Output      string `json:"outputPath"`
	Status      string `json:"status"`
	Error       string `json:"error,omitempty"`
	Unit        string `json:"unit,omitempty"`
	PID         int    `json:"pid,omitempty"`
	Start       int64  `json:"startTime"`
	Updated     int64  `json:"updatedAt"`
	StopAt      int64  `json:"stopRequestedAt,omitempty"`
	StopReason  string `json:"stopReason,omitempty"`
	End         int64  `json:"endTime,omitempty"`
	Exit        *int   `json:"exitCode,omitempty"`
	Signal      string `json:"signal,omitempty"`
	Confirmed   bool   `json:"confirmed"`
	Orphaned    bool   `json:"orphaned,omitempty"`
}

type shellLaunch struct {
	ID          string            `json:"id"`
	Request     string            `json:"requestId"`
	Agent       string            `json:"agentId"`
	Binary      string            `json:"binary"`
	Args        []string          `json:"args"`
	Env         map[string]string `json:"env"`
	Cwd         string            `json:"cwd"`
	Output      string            `json:"outputPath"`
	Description string            `json:"description"`
	Fingerprint string            `json:"fingerprint"`
	Resource    string            `json:"resource"`
	Background  bool              `json:"isBackgrounded"`
	Monitor     bool              `json:"monitor,omitempty"`
	Timeout     int64             `json:"timeoutMs"`
	MaxOutput   int64             `json:"maxOutputBytes"`
}

type shellUnit struct {
	pid       int
	kind      string
	wait      func() (int, string)
	empty     func() (bool, error)
	terminate func(force bool) error
	close     func()
}

type shellTask struct {
	row     shellRecord
	wake    chan struct{}
	changed chan struct{}
}

type shellStore struct {
	mu       sync.Mutex
	dir      string
	tasks    map[string]*shellTask
	revision uint64
	changed  chan struct{}
}

func shellKey(session, id string) string {
	sum := sha256.Sum256([]byte(session + "\x00" + id))
	return hex.EncodeToString(sum[:])
}

const shellRetention = 7 * 24 * time.Hour

func newShellStore(dir string) (*shellStore, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	store := &shellStore{dir: dir, tasks: map[string]*shellTask{}, changed: make(chan struct{})}
	files, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	for _, file := range files {
		if strings.HasPrefix(file.Name(), ".shell-") {
			os.Remove(filepath.Join(dir, file.Name()))
			continue
		}
		if !strings.HasSuffix(file.Name(), ".json") {
			continue
		}
		path := filepath.Join(dir, file.Name())
		data, err := os.ReadFile(path)
		if err != nil {
			return nil, err
		}
		var row shellRecord
		if json.Unmarshal(data, &row) != nil || shellKey(row.Session, row.ID)+".json" != file.Name() {
			return nil, errors.New("invalid shell task receipt")
		}
		if row.End > 0 && time.Since(time.UnixMilli(row.End)) > shellRetention {
			os.Remove(path)
			continue
		}
		// No kernel handle survived this instance. Never take control using
		// a numeric PID, even if a process with the same name exists now.
		if row.End == 0 {
			row.Status, row.Error = "unknown", "Previous hostd instance exited. Process ownership cannot be verified."
			// A previous foreground caller can no longer wait on this unit.
			// Keep it visible in the same session's list for reconciliation.
			row.Confirmed, row.Orphaned, row.Background = false, true, true
		}
		store.tasks[shellKey(row.Session, row.ID)] = &shellTask{row: row, changed: make(chan struct{})}
		store.revision = max(store.revision, row.Version)
	}
	return store, nil
}

func (m *shellStore) prune() {
	m.mu.Lock()
	defer m.mu.Unlock()
	for key, t := range m.tasks {
		if t.row.End != 0 && time.Since(time.UnixMilli(t.row.End)) > shellRetention {
			if err := os.Remove(filepath.Join(m.dir, key+".json")); err == nil || os.IsNotExist(err) {
				delete(m.tasks, key)
			}
		}
	}
}

// Caller holds mu. Broadcast after committing a complete state transition.
func (m *shellStore) publish(t *shellTask) error {
	m.revision++
	t.row.Version = m.revision
	t.row.Updated = time.Now().UnixMilli()
	data, err := json.Marshal(t.row)
	if err != nil {
		return err
	}
	name := filepath.Join(m.dir, shellKey(t.row.Session, t.row.ID)+".json")
	tmp, err := os.CreateTemp(m.dir, ".shell-")
	if err == nil {
		defer os.Remove(tmp.Name())
		_, err = tmp.Write(data)
		if closeErr := tmp.Close(); err == nil {
			err = closeErr
		}
		if err == nil {
			err = os.Rename(tmp.Name(), name)
		}
	}
	if err != nil {
		t.row.Error = "Could not persist shell task status"
	}
	close(t.changed)
	t.changed = make(chan struct{})
	close(m.changed)
	m.changed = make(chan struct{})
	return err
}

var shellID = regexp.MustCompile(`^[a-zA-Z0-9._:@-]{1,200}$`)
var shellLabel = regexp.MustCompile(`^[a-zA-Z0-9 ._-]{1,80}$`)

func (q shellLaunch) valid() bool {
	if !shellID.MatchString(q.ID) || !shellID.MatchString(q.Request) || !shellID.MatchString(q.Agent) ||
		!filepath.IsAbs(q.Binary) || !filepath.IsAbs(q.Cwd) || !filepath.IsAbs(q.Output) ||
		filepath.Base(q.Output) != q.ID+".output" || !shellLabel.MatchString(q.Description) ||
		!digestPattern.MatchString(q.Fingerprint) || q.Resource != "" && !digestPattern.MatchString(q.Resource) ||
		q.Timeout < 0 || q.Timeout > 7*24*60*60*1000 || q.MaxOutput <= 0 {
		return false
	}
	for k, v := range q.Env {
		if k == "" || strings.ContainsAny(k, "=\x00") || strings.ContainsRune(v, '\x00') {
			return false
		}
	}
	return true
}

type shellSnapshot struct {
	Instance string        `json:"instanceId"`
	Version  uint64        `json:"version"`
	Tasks    []shellRecord `json:"tasks"`
	More     bool          `json:"more"`
}

func (m *shellStore) snapshot(instance, session string, q shellQuery) shellSnapshot {
	rows := []shellRecord{}
	for _, t := range m.tasks {
		if q.BeforeVersion != 0 && (t.row.End == 0 || t.row.Version >= q.BeforeVersion) {
			continue
		}
		if t.row.Session == session && (q.Agent == "" || t.row.Agent == q.Agent) &&
			(q.ID == "" || q.ID == t.row.ID) && (t.row.End == 0 || q.History && (t.row.Background || q.ID != "")) {
			rows = append(rows, t.row)
		}
	}
	sort.Slice(rows, func(i, j int) bool {
		a, b := rows[i], rows[j]
		if (a.End == 0) != (b.End == 0) {
			return a.End == 0
		}
		return a.Version > b.Version
	})
	// Always include every live unit, followed by one page of immutable
	// history. A completed row's version is a stable cursor.
	active := sort.Search(len(rows), func(i int) bool { return rows[i].End != 0 })
	n := min(len(rows), active+200)
	return shellSnapshot{instance, m.revision, rows[:n], n < len(rows)}
}
