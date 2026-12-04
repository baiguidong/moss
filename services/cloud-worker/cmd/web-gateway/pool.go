package main

import (
	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"sync"
	"time"

	"moss/cloud-worker/internal/cloudid"
)

type object = map[string]any
type node struct {
	ID        string `json:"id"`
	Endpoint  string `json:"endpoint"`
	CA        string `json:"-"`
	Capacity  int    `json:"capacity"`
	Accepting int    `json:"accepting"`
	Assigned  int    `json:"assigned"`
}
type registration struct {
	ID, Endpoint, CA, Code string
	Capacity               int
}

func validOrigin(s string, secure bool) bool {
	u, e := url.Parse(s)
	return e == nil && (u.Scheme == "https" || !secure && u.Scheme == "http") && u.Hostname() != "" && u.User == nil && s == u.Scheme+"://"+u.Host
}
func validCapacity(n int) bool { return n >= 1 && n <= 10000 }
func parseCert(b string) (*x509.Certificate, error) {
	p, _ := pem.Decode([]byte(b))
	if p == nil {
		return nil, errors.New("invalid certificate")
	}
	return x509.ParseCertificate(p.Bytes)
}
func (g *gateway) registerLocal() error {
	capacity, err := strconv.Atoi(env("MOSS_CLOUD_MAX_USERS", "20"))
	if err != nil || !validCapacity(capacity) {
		return errors.New("invalid Worker capacity")
	}
	if os.Getenv("MOSS_LOCAL_WORKER_ENABLED") == "0" {
		return nil
	}
	ca, err := os.ReadFile("/run/local-worker.crt")
	if err != nil {
		return err
	}
	if _, err = parseCert(string(ca)); err != nil {
		return err
	}
	if err = writeAtomic("/run/local-trust/controller.crt", []byte(g.publicCert), 0644); err != nil {
		return err
	}
	_, err = g.db.Exec(`INSERT INTO workers VALUES('local','https://cloud-worker:9443',?,?,1) ON CONFLICT(id) DO UPDATE SET endpoint=excluded.endpoint,ca=excluded.ca`, ca, capacity)
	return err
}
func nodes(q reader) ([]node, error) {
	rows, err := q.Query(`SELECT id,endpoint,ca,capacity,accepting,(SELECT count(*) FROM worker_placements WHERE worker=workers.id) FROM workers ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []node{}
	for rows.Next() {
		var n node
		if err = rows.Scan(&n.ID, &n.Endpoint, &n.CA, &n.Capacity, &n.Accepting, &n.Assigned); err != nil {
			return nil, err
		}
		list = append(list, n)
	}
	return list, rows.Err()
}
func (g *gateway) transport(n node) (*http.Transport, error) {
	ca := x509.NewCertPool()
	if !ca.AppendCertsFromPEM([]byte(n.CA)) {
		return nil, errors.New("invalid Worker certificate")
	}
	return &http.Transport{TLSClientConfig: &tls.Config{RootCAs: ca, Certificates: []tls.Certificate{g.cert}, MinVersion: tls.VersionTLS12}, TLSHandshakeTimeout: 3 * time.Second, DialContext: (&net.Dialer{Timeout: 3 * time.Second}).DialContext, DisableKeepAlives: true}, nil
}

type httpError struct {
	status  int
	message string
}

func (e httpError) Error() string { return e.message }
func (g *gateway) call(ctx context.Context, n node, path string, input, output any, headers http.Header, timeout time.Duration) (http.Header, error) {
	transport, err := g.transport(n)
	if err != nil {
		return nil, err
	}
	var data []byte
	method := "GET"
	if input != nil {
		method = "POST"
		data, err = json.Marshal(input)
		if err != nil {
			return nil, err
		}
	}
	req, err := http.NewRequestWithContext(ctx, method, n.Endpoint+path, bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	if headers != nil {
		req.Header = headers.Clone()
	}
	req.Header.Set("Content-Type", "application/json")
	client := http.Client{Transport: transport, Timeout: timeout, CheckRedirect: noRedirect}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return nil, httpError{resp.StatusCode, fmt.Sprintf("Worker %s returned %d", n.ID, resp.StatusCode)}
	}
	if output != nil {
		err = json.NewDecoder(io.LimitReader(resp.Body, 16<<20)).Decode(output)
	}
	return resp.Header, err
}
func parallel[T any](list []node, f func(node) T) []T {
	results := make([]T, len(list))
	var wg sync.WaitGroup
	for i, n := range list {
		wg.Add(1)
		go func() { defer wg.Done(); results[i] = f(n) }()
	}
	wg.Wait()
	return results
}
func pinned(q reader, owner string) (node, error) {
	var n node
	err := q.QueryRow("SELECT id,endpoint,ca FROM workers JOIN worker_placements ON worker=id WHERE owner=?", owner).Scan(&n.ID, &n.Endpoint, &n.CA)
	return n, err
}
func (g *gateway) place(ctx context.Context, owner string) (node, error) {
	if n, err := pinned(g.db, owner); err != sql.ErrNoRows {
		return n, err
	}
	list, err := nodes(g.db)
	if err != nil {
		return node{}, err
	}
	capacities := parallel(list, func(n node) int {
		if n.Accepting == 0 || n.Assigned >= n.Capacity || n.ID == "local" && os.Getenv("MOSS_LOCAL_WORKER_ENABLED") == "0" {
			return 0
		}
		var health struct{ Protocol, ReleaseProtocol, Capacity int }
		_, e := g.call(ctx, n, "/healthz", nil, &health, nil, 2*time.Second)
		if e != nil || health.Protocol != 1 || os.Getenv("MOSS_WEB_IMAGE_ID") != "" && health.ReleaseProtocol != 1 {
			return 0
		}
		return health.Capacity
	})
	live := map[string]int{}
	for i, n := range list {
		live[n.ID] = capacities[i]
	}
	tx, err := g.db.BeginTx(ctx, nil)
	if err != nil {
		return node{}, err
	}
	defer tx.Rollback()
	if err = g.lease(tx); err != nil {
		return node{}, err
	}
	if n, e := pinned(tx, owner); e != sql.ErrNoRows {
		return n, e
	}
	list, err = nodes(tx)
	if err != nil {
		return node{}, err
	}
	var best node
	for _, n := range list {
		n.Capacity = min(n.Capacity, live[n.ID])
		if n.Accepting != 0 && n.Assigned < n.Capacity && (best.ID == "" || n.Assigned*best.Capacity < best.Assigned*n.Capacity) {
			best = n
		}
	}
	if best.ID == "" {
		return best, errors.New("没有可用的云电脑节点或节点配额已满")
	}
	if _, err = tx.Exec("INSERT INTO worker_placements VALUES(?,?)", owner, best.ID); err != nil {
		return node{}, err
	}
	return best, tx.Commit()
}
func (g *gateway) syncTarget(ctx context.Context, n node) error {
	image := os.Getenv("MOSS_WEB_IMAGE_ID")
	if image == "" {
		return nil
	}
	_, err := g.call(ctx, n, "/v1/update-target", object{"image": image, "ref": os.Getenv("MOSS_WEB_IMAGE")}, nil, nil, 5*time.Second)
	return err
}
func controlCA() (string, error) {
	b, e := os.ReadFile(env("MOSS_WORKER_CONTROL_CERT", "/run/moss-control.crt"))
	if e == nil {
		_, e = parseCert(string(b))
	}
	return string(b), e
}
func (g *gateway) ticket() (object, error) {
	origin := env("MOSS_CLOUD_PUBLIC_CONTROL", g.origin)
	if !validOrigin(origin, true) {
		return nil, errors.New("expected HTTPS control origin")
	}
	ca, e := controlCA()
	if e != nil {
		return nil, e
	}
	secret := randomID(32)
	expires := time.Now().Add(15 * time.Minute).UnixMilli()
	if _, e = g.db.Exec("DELETE FROM worker_join_tickets WHERE expires<=?", time.Now().UnixMilli()); e != nil {
		return nil, e
	}
	if _, e = g.db.Exec("INSERT INTO worker_join_tickets(hash,expires) VALUES(?,?)", cloudid.Digest(secret), expires); e != nil {
		return nil, e
	}
	data, _ := json.Marshal(object{"origin": origin, "ca": ca, "secret": secret})
	return object{"ticket": base64.RawURLEncoding.EncodeToString(data), "expires": expires}, nil
}

var workerID = regexp.MustCompile("^[a-z0-9][a-z0-9-]{0,62}$")
var pairCode = regexp.MustCompile("^[a-f0-9]{64}$")

func (g *gateway) redeem(ctx context.Context, secret string, r registration) (object, error) {
	cert, err := parseCert(r.CA)
	u, e := url.Parse(r.Endpoint)
	if err != nil || e != nil || net.ParseIP(u.Hostname()).To4() == nil || r.Endpoint != "https://"+u.Hostname()+":9443" || cert.VerifyHostname(u.Hostname()) != nil || !pairCode.MatchString(r.Code) {
		return nil, httpError{400, "invalid Worker identity"}
	}
	claimant := cloudid.Digest(cloudid.Key(r.ID, r.Endpoint, r.CA))
	hash := cloudid.Digest(secret)
	var completed bool
	err = g.db.QueryRow("UPDATE worker_join_tickets SET claimant=? WHERE hash=? AND expires>? AND (claimant IS NULL OR claimant=?) RETURNING completed", claimant, hash, time.Now().UnixMilli(), claimant).Scan(&completed)
	if err == sql.ErrNoRows {
		return nil, httpError{403, "加入凭据无效、已过期或已被其他节点使用"}
	}
	if err != nil {
		return nil, err
	}
	if completed {
		return object{"id": r.ID, "endpoint": r.Endpoint}, nil
	}
	r.Capacity = 20
	result, err := g.add(ctx, r, true)
	if err != nil {
		return nil, err
	}
	_, err = g.db.Exec("UPDATE worker_join_tickets SET completed=1 WHERE hash=? AND claimant=?", hash, claimant)
	return result, err
}
func (g *gateway) add(ctx context.Context, r registration, join bool) (object, error) {
	if !workerID.MatchString(r.ID) || r.ID == "local" || !validOrigin(r.Endpoint, true) || !validCapacity(r.Capacity) {
		return nil, errors.New("invalid Worker configuration")
	}
	var conflict bool
	err := g.db.QueryRow("SELECT EXISTS(SELECT 1 FROM workers WHERE (id=? OR endpoint=?) AND NOT(id=? AND endpoint=? AND ca=?))", r.ID, r.Endpoint, r.ID, r.Endpoint, r.CA).Scan(&conflict)
	if err != nil {
		return nil, err
	}
	if conflict {
		return nil, errors.New("Worker identity already in use")
	}
	n := node{ID: r.ID, Endpoint: r.Endpoint, CA: r.CA}
	route := "/healthz"
	if join {
		route = "/v1/paired"
	}
	if _, err = g.call(ctx, n, route, nil, nil, nil, 5*time.Second); err != nil {
		data := object{"code": r.Code, "origin": g.origin, "control": env("MOSS_CLOUD_PUBLIC_CONTROL", g.origin), "preview": os.Getenv("MOSS_WEB_PREVIEW_DOMAIN"), "certificate": g.publicCert}
		if join {
			ca, e := controlCA()
			if e != nil {
				return nil, e
			}
			data["controlCA"] = ca
		}
		if _, err = g.call(ctx, n, "/v1/pair", data, nil, nil, 5*time.Second); err != nil {
			return nil, err
		}
		if join {
			if _, err = g.call(ctx, n, route, nil, nil, nil, 5*time.Second); err != nil {
				return nil, err
			}
		}
	}
	tx, err := g.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if err = g.lease(tx); err != nil {
		return nil, err
	}
	if _, err = tx.Exec("INSERT OR IGNORE INTO workers VALUES(?,?,?,?,1)", r.ID, r.Endpoint, r.CA, r.Capacity); err != nil {
		return nil, err
	}
	var capacity int
	if err = tx.QueryRow("SELECT capacity FROM workers WHERE id=? AND endpoint=? AND ca=?", r.ID, r.Endpoint, r.CA).Scan(&capacity); err != nil {
		return nil, errors.New("Worker identity already in use")
	}
	if !join {
		capacity = r.Capacity
		if _, err = tx.Exec("UPDATE workers SET capacity=? WHERE id=?", capacity, r.ID); err != nil {
			return nil, err
		}
	}
	return object{"id": r.ID, "endpoint": r.Endpoint, "capacity": capacity}, tx.Commit()
}
