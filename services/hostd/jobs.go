package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sync"
	"time"
)

const jobRetention = 48 * time.Hour
const maxDownloadBytes = 250 << 20

var digestPattern = regexp.MustCompile("^[0-9a-f]{64}$")

type downloadSpec struct {
	Kind string `json:"kind"`
	Key  string `json:"requestKey"`
	Tag  string `json:"tag"`
	URL  string `json:"url"`
	Size int64  `json:"size"`
	Hash string `json:"sha256"`
}
type jobStatus struct {
	ID       string `json:"jobId"`
	Tag      string `json:"tag"`
	State    string `json:"state"`
	Revision int64  `json:"revision"`
	Received int64  `json:"receivedBytes"`
	Total    int64  `json:"totalBytes"`
	Created  int64  `json:"createdAt"`
	Updated  int64  `json:"updatedAt"`
	Error    string `json:"errorCode,omitempty"`
	Artifact string `json:"artifact,omitempty"`
}
type downloadJob struct {
	Status jobStatus    `json:"status"`
	Owner  string       `json:"owner"`
	Spec   downloadSpec `json:"spec"`
	cancel context.CancelFunc
}

type jobStore struct {
	mu     sync.Mutex
	dir    string
	client *http.Client
	items  map[string]*downloadJob
	subs   map[chan struct{}]string
	slots  chan struct{}
}

func terminal(state string) bool {
	return state == "succeeded" || state == "failed" || state == "canceled"
}
func validURL(u *url.URL) bool {
	if u == nil || u.Hostname() == "" || u.User != nil {
		return false
	}
	if u.Scheme == "https" {
		return true
	}
	local := u.Hostname() == "127.0.0.1" || u.Hostname() == "localhost" || u.Hostname() == "::1"
	return os.Getenv("NODE_ENV") != "production" && local && u.Scheme == "http"
}
func newJobStore(dir string) (*jobStore, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	store := &jobStore{dir: dir, items: map[string]*downloadJob{}, subs: map[chan struct{}]string{}, slots: make(chan struct{}, 3)}
	store.client = &http.Client{CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) > 8 || !validURL(req.URL) || (via[0].URL.Scheme == "https" && req.URL.Scheme != "https") {
			return errors.New("invalid redirect")
		}
		return nil
	}}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		if filepath.Ext(e.Name()) != ".json" {
			continue
		}
		b, err := os.ReadFile(filepath.Join(dir, e.Name()))
		if err != nil {
			return nil, err
		}
		var j downloadJob
		if err = json.Unmarshal(b, &j); err != nil {
			return nil, err
		}
		if !digestPattern.MatchString(j.Status.ID) || e.Name() != j.Status.ID+".json" {
			return nil, errors.New("invalid job record")
		}
		// A previous release may have removed the artifact just before shutdown.
		if j.Status.State == "succeeded" {
			if _, err := os.Stat(store.path(&j, ".data")); os.IsNotExist(err) {
				if err := store.remove(&j); err != nil {
					return nil, err
				}
				continue
			}
		}
		store.items[j.Status.ID] = &j
		if !terminal(j.Status.State) {
			store.recoverJob(&j)
			if err := store.save(&j); err != nil {
				return nil, err
			}
		}
		os.Remove(store.path(&j, ".part"))
	}
	store.prune()
	return store, nil
}
func (d *jobStore) path(j *downloadJob, ext string) string {
	return filepath.Join(d.dir, j.Status.ID+ext)
}
func (d *jobStore) recoverJob(j *downloadJob) {
	j.Status.State = "failed"
	j.Status.Error = "interrupted"
	j.Status.Revision = max(j.Status.Revision+1, time.Now().UnixMicro())
	j.Status.Updated = time.Now().UnixMilli()
	f, err := os.Open(d.path(j, ".data"))
	if err != nil {
		return
	}
	defer f.Close()
	h := sha256.New()
	n, err := io.Copy(h, io.LimitReader(f, j.Spec.Size+1))
	if err == nil && n == j.Spec.Size && hex.EncodeToString(h.Sum(nil)) == j.Spec.Hash {
		j.Status.State = "succeeded"
		j.Status.Error = ""
		j.Status.Artifact = j.Status.ID + ".data"
		j.Status.Received = n
	}
}
func (d *jobStore) prune() {
	d.mu.Lock()
	defer d.mu.Unlock()
	for id, j := range d.items {
		if terminal(j.Status.State) && time.Since(time.UnixMilli(j.Status.Updated)) >= jobRetention {
			if err := d.remove(j); err == nil {
				delete(d.items, id)
			}
		}
	}
}
func (d *jobStore) remove(j *downloadJob) error {
	for _, ext := range []string{".data", ".json"} {
		if err := os.Remove(d.path(j, ext)); err != nil && !os.IsNotExist(err) {
			return err
		}
	}
	return nil
}
func (d *jobStore) save(j *downloadJob) error {
	b, err := json.Marshal(j)
	if err != nil {
		return err
	}
	tmp := d.path(j, ".tmp")
	if err = os.WriteFile(tmp, b, 0600); err != nil {
		return err
	}
	return os.Rename(tmp, d.path(j, ".json"))
}
func (d *jobStore) notify(owner string) {
	for ch, o := range d.subs {
		if o == owner {
			select {
			case ch <- struct{}{}:
			default:
			}
		}
	}
}
func (d *jobStore) submit(owner string, spec downloadSpec, done func()) (jobStatus, int, string) {
	u, err := url.Parse(spec.URL)
	if err != nil || !validURL(u) || spec.Kind != "download" || !digestPattern.MatchString(spec.Key) || !digestPattern.MatchString(spec.Tag) || !digestPattern.MatchString(spec.Hash) || spec.Size <= 0 || spec.Size > maxDownloadBytes {
		return jobStatus{}, 400, "invalid_job"
	}
	id := fmt.Sprintf("%x", sha256.Sum256([]byte(owner+":"+spec.Key)))
	d.mu.Lock()
	defer d.mu.Unlock()
	if j := d.items[id]; j != nil {
		if j.Spec != spec {
			return jobStatus{}, 409, "request_conflict"
		}
		return j.Status, 200, ""
	}
	now := time.Now().UnixMilli()
	j := &downloadJob{Spec: spec, Owner: owner, Status: jobStatus{ID: id, Tag: spec.Tag, Total: spec.Size, Created: now, Updated: now, Revision: 1, State: "queued"}}
	if err := d.save(j); err != nil {
		return jobStatus{}, 500, "storage_error"
	}
	ctx, cancel := context.WithCancel(context.Background())
	j.cancel = cancel
	d.items[id] = j
	d.notify(owner)
	go func() { defer done(); defer cancel(); d.run(ctx, j) }()
	return j.Status, 202, ""
}
func (d *jobStore) change(j *downloadJob, state string, received int64) {
	j.Status.Revision = max(j.Status.Revision+1, time.Now().UnixMicro())
	j.Status.Updated = time.Now().UnixMilli()
	j.Status.State = state
	j.Status.Received = received
	d.notify(j.Owner)
}
func (d *jobStore) run(ctx context.Context, j *downloadJob) {
	select {
	case d.slots <- struct{}{}:
		defer func() { <-d.slots }()
	case <-ctx.Done():
	}
	code := ""
	var n int64
	if ctx.Err() == nil {
		d.mu.Lock()
		d.change(j, "running", 0)
		d.mu.Unlock()
		n, code = d.download(ctx, j)
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	defer os.Remove(d.path(j, ".part"))
	state := "failed"
	if ctx.Err() != nil {
		state = "canceled"
		code = ""
	} else if code == "" {
		if err := os.Rename(d.path(j, ".part"), d.path(j, ".data")); err != nil {
			code = "storage_error"
		} else {
			state = "succeeded"
			j.Status.Artifact = j.Status.ID + ".data"
		}
	}
	j.cancel = nil
	j.Status.Error = code
	d.change(j, state, n)
	// Readers and event writers acquire mu, so a terminal event follows its disk commit.
	if err := d.save(j); err != nil {
		j.Status.State = "failed"
		j.Status.Artifact = ""
		j.Status.Error = "storage_error"
		os.Remove(d.path(j, ".data"))
	}
}
func (d *jobStore) download(parent context.Context, j *downloadJob) (int64, string) {
	ctx, cancel := context.WithCancel(parent)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "GET", j.Spec.URL, nil)
	if err != nil {
		return 0, "invalid_job"
	}
	req.Header.Set("User-Agent", "Moss/1.0")
	timer := time.AfterFunc(time.Minute, cancel)
	defer timer.Stop()
	resp, err := d.client.Do(req)
	if err != nil {
		return 0, "download_failed"
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return 0, "download_failed"
	}
	if resp.ContentLength >= 0 && resp.ContentLength != j.Spec.Size {
		return 0, "size_mismatch"
	}
	file, err := os.OpenFile(d.path(j, ".part"), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return 0, "storage_error"
	}
	defer file.Close()
	h := sha256.New()
	w := io.MultiWriter(file, h)
	buffer := make([]byte, 64<<10)
	var received int64
	var last time.Time
	for {
		n, readErr := resp.Body.Read(buffer)
		if n > 0 {
			timer.Reset(time.Minute)
			received += int64(n)
			if received > j.Spec.Size {
				return received, "size_mismatch"
			}
			if _, err := w.Write(buffer[:n]); err != nil {
				return received, "storage_error"
			}
			if time.Since(last) >= 250*time.Millisecond {
				d.mu.Lock()
				d.change(j, "running", received)
				d.mu.Unlock()
				last = time.Now()
			}
		}
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			return received, "download_failed"
		}
	}
	d.mu.Lock()
	d.change(j, "verifying", received)
	d.mu.Unlock()
	if received != j.Spec.Size {
		return received, "size_mismatch"
	}
	if hex.EncodeToString(h.Sum(nil)) != j.Spec.Hash {
		return received, "digest_mismatch"
	}
	if err := file.Sync(); err != nil {
		return received, "storage_error"
	}
	if err := file.Close(); err != nil {
		return received, "storage_error"
	}
	return received, ""
}
