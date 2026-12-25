package main

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/rand/v2"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"golang.org/x/mod/semver"
)

type marketApp struct {
	ID         string `json:"appId"`
	Name       string `json:"displayName"`
	Summary    string `json:"summary"`
	Version    string `json:"targetVersion"`
	Compatible bool   `json:"compatible"`
	Publisher  string `json:"publisher,omitempty"`
}
type localApp struct {
	Version   string `json:"version"`
	Modified  bool   `json:"modified"`
	Blocked   bool   `json:"blocked"`
	Publisher string `json:"publisher,omitempty"`
}
type marketNotice struct {
	marketApp
	Event     string `json:"eventId"`
	Kind      string `json:"kind"`
	Current   string `json:"currentVersion,omitempty"`
	Modified  bool   `json:"localModification,omitempty"`
	Detected  int64  `json:"detectedAt"`
	Announced bool   `json:"announced"`
}
type marketHistory struct {
	Ignored   string `json:"ignoredThrough,omitempty"`
	Announced string `json:"announcedThrough,omitempty"`
}
type marketCatalog struct {
	Generated int64
	History   map[string]marketHistory
	Apps      []marketApp
	Notices   []marketNotice
}
type marketState struct {
	Revision      int64
	Catalog       string
	Catalogs      map[string]*marketCatalog
	Checked, Next int64
	Failures      int
	LastFailure   int64
}
type marketQuery struct {
	Mode      string              `json:"mode"`
	Catalog   string              `json:"catalogId"`
	Generated int64               `json:"generatedAt"`
	Apps      []marketApp         `json:"apps"`
	Previous  []string            `json:"previous"`
	Installed map[string]localApp `json:"installed"`
	Events    []string            `json:"events"`
	Revision  int64               `json:"revision"`
	Started   int64               `json:"startedAt"`
	Resumed   int64               `json:"resumedAt"`
}
type marketResult struct {
	Revision int64          `json:"revision"`
	Notices  []marketNotice `json:"notices"`
	Claimed  []string       `json:"claimed,omitempty"`
	Due      bool           `json:"due,omitempty"`
}
type marketStore struct {
	sync.Mutex
	changed chan struct{}
	leases  map[string]int64
}

func (m *marketState) reconcile(owner string, q marketQuery, now int64) {
	if q.Mode == "failed" {
		delays := []time.Duration{5 * time.Minute, 15 * time.Minute, time.Hour, 6 * time.Hour}
		m.Next = now + delays[min(m.Failures, len(delays)-1)].Milliseconds()
		m.Failures++
		m.LastFailure = now
		return
	}
	if q.Mode == "fresh" || (q.Mode == "cache" && m.Catalog == "") {
		m.Catalog = q.Catalog
	}
	if m.Catalog == "" {
		return
	}
	c := m.Catalogs[m.Catalog]
	first := c == nil
	if first {
		c = &marketCatalog{History: map[string]marketHistory{}}
		m.Catalogs[m.Catalog] = c
		for _, id := range q.Previous {
			c.History[id] = marketHistory{}
		}
	}
	if q.Mode == "fresh" {
		m.Checked = now
		m.Next = now + (6*time.Hour + rand.N(10*time.Minute)).Milliseconds()
		m.Failures = 0
	}
	// A disk cache can seed a new profile, never replace a newer hostd baseline.
	if first || q.Mode == "fresh" && q.Generated >= c.Generated {
		c.Generated = q.Generated
		c.Apps = q.Apps
	}
	old := make(map[string]marketNotice, len(c.Notices))
	for _, n := range c.Notices {
		old[n.ID] = n
	}
	c.Notices = nil
	for _, a := range c.Apps {
		h, seen := c.History[a.ID]
		c.History[a.ID] = h
		if !a.Compatible {
			continue
		}
		prior := old[a.ID]
		n := marketNotice{marketApp: a, Detected: now, Kind: "new"}
		version := ""
		if local, installed := q.Installed[a.ID]; installed {
			version = semver.Canonical(fullVersion(a.Version))
			if local.Blocked || local.Publisher != "" && a.Publisher != "" && local.Publisher != a.Publisher {
				continue
			}
			if fullVersion(local.Version) == "" {
				if prior.Kind == "update" {
					c.Notices = append(c.Notices, prior)
				}
				continue
			}
			if semver.Compare(version, fullVersion(local.Version)) <= 0 || semver.Compare(version, h.Ignored) <= 0 {
				continue
			}
			n.Kind = "update"
			n.Current = local.Version
			n.Modified = local.Modified
			n.Announced = semver.Compare(version, h.Announced) <= 0
		} else if prior.Kind != "new" && (seen || first && q.Previous == nil) {
			continue
		}
		n.Event = fmt.Sprintf("%x", sha256.Sum256([]byte(owner+"\x00"+m.Catalog+"\x00"+a.ID+"\x00"+n.Kind+"\x00"+version)))
		if prior.Event == n.Event {
			n.Detected = prior.Detected
			n.Announced = prior.Announced
		}
		c.Notices = append(c.Notices, n)
	}
}

func (c *marketCatalog) act(q marketQuery) (claimed []string, dirty bool) {
	if c == nil {
		return
	}
	targets := make(map[string]bool, len(q.Events))
	for _, id := range q.Events {
		targets[id] = true
	}
	c.Notices = slices.DeleteFunc(c.Notices, func(n marketNotice) bool {
		if !targets[n.Event] || q.Mode == "viewed" && n.Kind != "new" || q.Mode == "claim" {
			return false
		}
		if n.Kind == "update" {
			h := c.History[n.ID]
			h.Ignored = semver.Canonical(fullVersion(n.Version))
			c.History[n.ID] = h
		}
		dirty = true
		return true
	})
	if q.Mode == "claim" {
		for i, n := range c.Notices {
			if n.Announced || !targets[n.Event] {
				continue
			}
			if n.Kind == "update" {
				h := c.History[n.ID]
				h.Announced = semver.Canonical(fullVersion(n.Version))
				c.History[n.ID] = h
			}
			c.Notices[i].Announced = true
			claimed = append(claimed, n.Event)
			dirty = true
		}
	}
	return
}

func saveMarketState(name string, m *marketState) error {
	dir := filepath.Dir(name)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, ".notices-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(m)
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), name)
}

func (q marketQuery) valid(op string) bool {
	if len(q.Events) > 1000 {
		return false
	}
	switch op {
	case "claim":
		return q.Mode == "claim"
	case "action":
		return q.Mode == "ignore" || q.Mode == "viewed"
	case "wait":
		return q.Started > 0 && q.Started <= time.Now().Add(time.Minute).UnixMilli()
	case "sync":
		if q.Mode == "failed" {
			return true
		}
		if q.Installed == nil || len(q.Installed) > 4096 {
			return false
		}
		if q.Mode == "installed" {
			return true
		}
		if (q.Mode != "fresh" && q.Mode != "cache") || q.Catalog == "" || q.Apps == nil || len(q.Apps) > 1000 || len(q.Previous) > 1000 {
			return false
		}
		ids := map[string]bool{}
		for _, a := range q.Apps {
			if ids[a.ID] || a.ID == "" || len(a.ID) > 80 || fullVersion(a.Version) == "" {
				return false
			}
			ids[a.ID] = true
		}
		return true
	}
	return op == "state"
}

// Reload under the lock so a failed write cannot publish an in-memory acknowledgement.
func (s *service) marketRequest(owner, op string, q marketQuery, now int64) (marketResult, <-chan struct{}, int64, error) {
	store := &s.market
	store.Lock()
	defer store.Unlock()
	if store.changed == nil {
		store.changed = make(chan struct{})
		store.leases = map[string]int64{}
	}
	name := filepath.Join(s.home, "hostd", "market-notices", owner+".json")
	m := marketState{Catalogs: map[string]*marketCatalog{}}
	var result marketResult
	data, err := os.ReadFile(name)
	if err == nil {
		err = json.Unmarshal(data, &m)
	}
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return result, nil, 0, err
	}
	var due int64
	dirty := false
	switch op {
	case "sync":
		m.reconcile(owner, q, now)
		dirty = true
	case "action", "claim":
		result.Claimed, dirty = m.Catalogs[m.Catalog].act(q)
	case "wait":
		if m.Revision == q.Revision {
			due = m.Next
			if due == 0 || (m.Checked < q.Started-300000 && m.Failures == 0) {
				due = q.Started + 30000
			}
			if m.Failures > 0 && q.Resumed > m.LastFailure && q.Resumed <= now {
				due = min(due, max(q.Resumed, m.LastFailure+30000))
			}
			due = max(due, store.leases[owner])
			if due <= now {
				result.Due = true
				store.leases[owner] = now + 60000
				due = 0
			}
		}
	}
	if dirty {
		m.Revision++
		if err := saveMarketState(name, &m); err != nil {
			return result, nil, 0, err
		}
		if op == "sync" && (q.Mode == "fresh" || q.Mode == "failed") {
			delete(store.leases, owner)
		}
		close(store.changed)
		store.changed = make(chan struct{})
	}
	result.Revision = m.Revision
	result.Notices = []marketNotice{}
	if c := m.Catalogs[m.Catalog]; c != nil && c.Notices != nil {
		result.Notices = c.Notices
	}
	return result, store.changed, due, nil
}

func (s *service) marketNotices(w http.ResponseWriter, r *http.Request) {
	owner := ownerFor(w, r)
	if owner == "" {
		return
	}
	op := filepath.Base(r.URL.Path)
	var q marketQuery
	if op != "state" {
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 5<<20))
		if dec.Decode(&q) != nil || dec.Decode(new(any)) != io.EOF || !q.valid(op) {
			respond(w, 400, map[string]string{"code": "invalid_market_request"})
			return
		}
	}
	s.mu.Lock()
	if s.stopping {
		s.mu.Unlock()
		respond(w, 503, map[string]string{"code": "service_stopping"})
		return
	}
	s.active++
	if op == "wait" {
		s.scheduleWaits++
	}
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		s.active--
		if op == "wait" {
			s.scheduleWaits--
		}
		s.lastUse = time.Now()
		s.mu.Unlock()
	}()
	controller := http.NewResponseController(w)
	for {
		result, changed, due, err := s.marketRequest(owner, op, q, time.Now().UnixMilli())
		if err != nil {
			respond(w, 500, map[string]string{"code": "market_storage_error"})
			return
		}
		if due == 0 {
			controller.SetWriteDeadline(time.Now().Add(5 * time.Second))
			respond(w, 200, result)
			return
		}
		controller.SetWriteDeadline(time.Time{})
		timer := time.NewTimer(time.Until(time.UnixMilli(due)))
		select {
		case <-r.Context().Done():
			timer.Stop()
			return
		case <-s.closed:
			timer.Stop()
			respond(w, 503, map[string]string{"code": "service_stopping"})
			return
		case <-changed:
			timer.Stop()
		case <-timer.C:
		}
	}
}
