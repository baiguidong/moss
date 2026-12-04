package main

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

const idExpr = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"

var installationID = regexp.MustCompile("^" + idExpr + "$")
var runtimePath = regexp.MustCompile("^/runtime/(" + idExpr + ")$")
var syncPath = regexp.MustCompile("^/sync/(" + idExpr + ")(/prepare/([0-9]+))?$")

type app struct {
	ID       string
	Artifact artifact
	Pending  *artifact
	Revision int64
}
type host struct {
	engine                *docker
	root, planURL, secret string
	http                  *http.Client
	mu                    sync.Mutex
}

func (h *host) plan(ctx context.Context) ([]app, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "POST", h.planURL, strings.NewReader("{}"))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+h.secret)
	req.Header.Set("Content-Type", "application/json")
	res, err := h.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("control plane HTTP %d", res.StatusCode)
	}
	var plan struct{ Apps []app }
	b, err := limitedRead(res.Body, 16<<20)
	if err != nil {
		return nil, err
	}
	if err = json.Unmarshal(b, &plan); err != nil {
		return nil, err
	}
	if plan.Apps == nil {
		return nil, errors.New("missing runtime plan")
	}
	seen := map[string]bool{}
	for _, a := range plan.Apps {
		if !installationID.MatchString(a.ID) || seen[a.ID] {
			return nil, errors.New("invalid installation in runtime plan")
		}
		seen[a.ID] = true
		if err := a.Artifact.validate(); err != nil {
			return nil, err
		}
	}
	return plan.Apps, nil
}
func (h *host) ensure(ctx context.Context, a app, c *container, prepare, abort bool) error {
	d := h.engine
	desired := a.Artifact
	if prepare {
		desired = *a.Pending
	}
	if err := desired.validate(); err != nil {
		return err
	}
	if err := d.ensureNetwork(ctx, a.ID); err != nil {
		return err
	}
	s := appStorage(h.root, a.ID)
	record, err := s.pending()
	if err != nil {
		return err
	}
	if record != nil && record.To != desired.SHA256 {
		// Let the publisher commit after a successful prepare, even when a periodic sync is queued.
		if !abort && !prepare && a.Pending != nil && a.Pending.SHA256 == record.To && record.Revision == a.Revision && time.Since(record.PreparedAt) < 30*time.Second {
			return nil
		}
		if c != nil {
			if err = d.stop(ctx, c); err != nil {
				return err
			}
			if err = d.remove(ctx, c); err != nil {
				return err
			}
			c = nil
		}
		if err = s.restore(ctx, record); err != nil {
			return err
		}
		record = nil
	}
	if c != nil && c.Labels[packageLabel] == desired.SHA256 {
		if c.State != "running" {
			if err = d.start(ctx, c.ID); err != nil {
				return err
			}
		}
		if err = d.ready(ctx, c.ID); err != nil {
			return err
		}
	} else {
		pkg, err := h.stage(ctx, desired)
		if err != nil {
			return err
		}
		image, err := d.baseImage(ctx)
		if err != nil {
			return err
		}
		if err = os.MkdirAll(s.data, 0700); err != nil {
			return err
		}
		if err = os.Chown(s.data, 1000, 1000); err != nil {
			return err
		}
		if c != nil {
			if err = d.stop(ctx, c); err != nil {
				return err
			}
			if record == nil {
				if err = s.backup(ctx, c.Labels[packageLabel], desired.SHA256, a.Revision); err != nil {
					return errors.Join(err, d.start(ctx, c.ID))
				}
			}
			if err = d.remove(ctx, c); err != nil {
				return err
			}
		}
		if err = d.launch(ctx, a.ID, desired.SHA256, image, pkg, s.data); err != nil {
			return err
		}
	}
	if !prepare {
		if err = os.Remove(s.journal); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	return nil
}

func (h *host) cleanup(ctx context.Context, desired map[string]bool, containers []container) error {
	d := h.engine
	for i := range containers {
		c := &containers[i]
		if desired[c.Labels[installationLabel]] {
			continue
		}
		if err := d.stop(ctx, c); err != nil {
			return err
		}
		if err := d.remove(ctx, c); err != nil {
			return err
		}
	}
	var nets []network
	if err := d.call(ctx, "GET", "/networks"+d.filter(), nil, &nets); err != nil {
		return err
	}
	for _, n := range nets {
		if desired[n.Labels[installationLabel]] {
			continue
		}
		if n.Labels[ownerLabel] != d.owner || !installationID.MatchString(n.Labels[installationLabel]) {
			return errors.New("unexpected network ownership")
		}
		path := "/networks/" + n.ID
		var net network
		if err := d.call(ctx, "GET", path, nil, &net); err != nil {
			return err
		}
		var gw struct{ ID string }
		if err := d.call(ctx, "GET", "/containers/"+url.PathEscape(d.gateway)+"/json", nil, &gw); err != nil {
			return err
		}
		if _, ok := net.Containers[gw.ID]; ok {
			if err := d.call(ctx, "POST", path+"/disconnect", object{"Container": gw.ID}, nil); err != nil {
				return err
			}
		}
		if err := d.call(ctx, "DELETE", path, nil, nil); err != nil {
			return err
		}
	}
	return nil
}
func (h *host) converge(ctx context.Context, id string, revision *int64, abort bool) error {
	apps, err := h.plan(ctx)
	if err != nil {
		return err
	}
	desired := map[string]bool{}
	var containers []container
	d := h.engine
	if err = d.call(ctx, "GET", "/containers/json"+d.filter()+"&all=1", nil, &containers); err != nil {
		return err
	}
	installed := map[string]*container{}
	for i := range containers {
		c := &containers[i]
		key := c.Labels[installationLabel]
		if c.Labels[ownerLabel] != d.owner || !installationID.MatchString(key) || installed[key] != nil {
			return errors.New("invalid owned container inventory")
		}
		installed[key] = c
	}
	var failure error
	for _, a := range apps {
		desired[a.ID] = true
		if id != "" && a.ID != id {
			continue
		}
		if revision != nil && (a.Revision != *revision || a.Pending == nil) {
			return errors.New("prepared release has changed")
		}
		if err := h.ensure(ctx, a, installed[a.ID], revision != nil, abort); err != nil {
			failure = errors.Join(failure, fmt.Errorf("installation %s: %w", a.ID, err))
		}
	}
	if revision != nil && !desired[id] {
		return errors.New("installation no longer exists")
	}
	return errors.Join(failure, h.cleanup(ctx, desired, containers))
}
func (h *host) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	m := syncPath.FindStringSubmatch(r.URL.Path)
	got, want := sha256.Sum256([]byte(r.Header.Get("Authorization"))), sha256.Sum256([]byte("Bearer "+h.secret))
	if subtle.ConstantTimeCompare(got[:], want[:]) != 1 {
		w.WriteHeader(403)
		return
	}
	if r.Method == "POST" && r.URL.Path == "/packages/import" {
		h.importPackage(w, r)
		return
	}
	if status := runtimePath.FindStringSubmatch(r.URL.Path); r.Method == "GET" && status != nil {
		state, err := h.engine.runtimeState(r.Context(), status[1])
		if err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(object{"state": state})
		return
	}
	if r.Method != "POST" || m == nil {
		w.WriteHeader(403)
		return
	}
	var rev *int64
	if m[3] != "" {
		v, err := strconv.ParseInt(m[3], 10, 64)
		if err != nil {
			w.WriteHeader(400)
			return
		}
		rev = &v
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if r.Context().Err() != nil {
		return
	}
	if err := h.converge(r.Context(), m[1], rev, false); err != nil {
		log.Printf("app sync: %v", err)
		if rev != nil {
			if restoreErr := h.converge(context.Background(), m[1], nil, true); restoreErr != nil {
				log.Printf("app recovery: %v", restoreErr)
			}
		}
		w.WriteHeader(503)
		return
	}
	w.WriteHeader(200)
}
func main() {
	root := os.Getenv("MOSS_APP_STATE")
	owner := os.Getenv("MOSS_APP_PROJECT")
	gw := os.Getenv("MOSS_APP_GATEWAY_CONTAINER")
	image := os.Getenv("MOSS_APP_NODE_IMAGE")
	secret := os.Getenv("MOSS_SERVER_APP_GATEWAY_SECRET")
	u, err := url.Parse(os.Getenv("MOSS_SERVER_APP_CONTROL_URL"))
	if !filepath.IsAbs(root) || owner == "" || gw == "" || image == "" || len(secret) < 32 || err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		log.Fatal("invalid app host configuration")
	}
	socket := os.Getenv("MOSS_DOCKER_SOCKET")
	if socket == "" {
		socket = "/var/run/docker.sock"
	}
	h := &host{engine: engine(socket, owner, gw, image), root: root, planURL: u.ResolveReference(&url.URL{Path: "/internal/server-apps/runtime-plan"}).String(), secret: secret,
		http: &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
	go func() {
		for {
			h.mu.Lock()
			err := h.converge(context.Background(), "", nil, false)
			h.mu.Unlock()
			if err != nil {
				log.Printf("app reconciliation: %v", err)
			}
			time.Sleep(30 * time.Second)
		}
	}()
	log.Fatal((&http.Server{Addr: ":43243", Handler: h, ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second}).ListenAndServe())
}
