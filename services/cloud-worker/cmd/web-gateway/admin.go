package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"moss/cloud-worker/internal/cloudid"
)

type placement struct{ ID, Org, User, Worker string }

func (g *gateway) placements() ([]placement, error) {
	rows, e := g.db.Query("SELECT owner,worker FROM worker_placements ORDER BY owner")
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	list := []placement{}
	for rows.Next() {
		var owner, worker string
		if e = rows.Scan(&owner, &worker); e != nil {
			return nil, e
		}
		var ids []string
		if e = json.Unmarshal([]byte(owner), &ids); e != nil || len(ids) != 2 {
			return nil, errors.New("invalid placement identity")
		}
		list = append(list, placement{cloudid.Environment(owner), ids[0], ids[1], worker})
	}
	return list, rows.Err()
}
func (g *gateway) admin(limited bool) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := g.lease(g.db); err != nil {
			fail(w, err, 503)
			return
		}
		result, code, err := g.manage(w, r, limited)
		if err != nil {
			respond(w, code, object{"error": err.Error()})
			return
		}
		respond(w, code, result)
	})
}
func (g *gateway) manage(w http.ResponseWriter, r *http.Request, limited bool) (any, int, error) {
	p := r.URL.Path
	ctx := r.Context()
	switch {
	case p == "/workers" && r.Method == "GET":
		list, e := nodes(g.db)
		if e != nil {
			return nil, 409, e
		}
		type status struct {
			node
			Online bool `json:"online"`
		}
		return parallel(list, func(n node) status {
			_, e := g.call(ctx, n, "/healthz", nil, nil, nil, 2*time.Second)
			return status{n, e == nil}
		}), 200, nil
	case p == "/workers" && r.Method == "POST":
		var reg registration
		if e := readInput(w, r, &reg); e != nil {
			return nil, 400, e
		}
		v, e := g.add(ctx, reg, false)
		if e != nil {
			return nil, 409, e
		}
		return v, 200, nil
	case p == "/workers" && r.Method == "PATCH":
		var req struct {
			ID        string
			Accepting *bool
			Capacity  int
		}
		if e := readInput(w, r, &req); e != nil {
			return nil, 400, e
		}
		if req.Accepting == nil || !validCapacity(req.Capacity) {
			return nil, 409, errors.New("invalid Worker settings")
		}
		res, e := g.db.Exec("UPDATE workers SET accepting=?,capacity=? WHERE id=?", *req.Accepting, req.Capacity, req.ID)
		if e != nil {
			return nil, 409, e
		}
		if n, e := res.RowsAffected(); e != nil || n != 1 {
			return nil, 409, errors.New("unknown Worker")
		}
		return object{"id": req.ID, "capacity": req.Capacity, "accepting": *req.Accepting}, 200, nil
	case p == "/workers":
		return nil, 405, errors.New("method not allowed")
	case p == "/workers/tickets" && r.Method == "POST":
		v, e := g.ticket()
		if e != nil {
			return nil, 409, e
		}
		return v, 201, nil
	case (p == "/workers/environments" || !limited && p == "/environments") && r.Method == "GET":
		placed, e := g.placements()
		if e != nil {
			return nil, 409, e
		}
		list, e := nodes(g.db)
		if e != nil {
			return nil, 409, e
		}
		lists := parallel(list, func(n node) []object {
			var rows []object
			if _, e := g.call(ctx, n, "/v1/environments", nil, &rows, nil, 5*time.Second); e == nil {
				for _, row := range rows {
					row["workerId"] = n.ID
				}
				return rows
			}
			rows = nil
			for _, v := range placed {
				if v.Worker == n.ID {
					rows = append(rows, object{"workerId": n.ID, "id": v.ID, "orgId": v.Org, "userId": v.User, "state": "unavailable"})
				}
			}
			return rows
		})
		all := []object{}
		for _, rows := range lists {
			all = append(all, rows...)
		}
		return all, 200, nil
	case !limited && r.Method == "POST" && (p == "/stop" || p == "/upgrade"):
		var req struct{ ID, Image string }
		if e := readInput(w, r, &req); e != nil {
			return nil, 400, e
		}
		placed, e := g.placements()
		if e != nil {
			return nil, 409, e
		}
		for _, v := range placed {
			if v.ID != req.ID {
				continue
			}
			n, e := pinned(g.db, cloudid.Key(v.Org, v.User))
			if e != nil {
				return nil, 409, e
			}
			var result any
			if _, e = g.call(ctx, n, "/v1"+p, object{"id": v.ID, "image": req.Image}, &result, nil, 10*time.Minute); e != nil {
				return nil, 409, e
			}
			if p == "/stop" {
				g.mu.Lock()
				defer g.mu.Unlock()
				if _, e := g.db.Exec("DELETE FROM mobile_sessions WHERE env=?", v.ID); e != nil {
					return nil, 500, e
				}
				for id, s := range g.sessions {
					if s.envID == v.ID {
						g.forgetLocked(id)
					}
				}
			}
			return result, 200, nil
		}
		return nil, 404, errors.New("没有找到此云电脑的 Worker 分配记录")
	default:
		return nil, 404, errors.New("unknown command")
	}
}

func cli(args []string) error {
	if len(args) == 0 {
		return errors.New("missing command")
	}
	var route string
	var b []byte
	socket := filepath.Join(stateDir(), "admin.sock")
	client := http.Client{Timeout: 10 * time.Minute}
	switch {
	case args[0] == "healthcheck" && len(args) == 1:
		client.Timeout = 3 * time.Second
		res, e := client.Get("http://127.0.0.1:" + env("MOSS_WEB_PORT", "43128") + "/healthz")
		if e != nil {
			return e
		}
		defer res.Body.Close()
		if res.StatusCode != 200 {
			return errors.New(res.Status)
		}
		return nil
	case args[0] == "workers" && len(args) == 1:
		route = "/workers"
		socket = env("MOSS_WORKER_ADMIN_SOCKET", socket)
	case args[0] == "list" && len(args) == 1:
		route = "/environments"
	case args[0] == "stop" && len(args) == 2:
		route = "/stop"
		b, _ = json.Marshal(object{"id": args[1]})
	case args[0] == "upgrade" && len(args) == 3:
		route = "/upgrade"
		b, _ = json.Marshal(object{"id": args[1], "image": args[2]})
	default:
		return errors.New("usage: moss-web-gateway [healthcheck | workers | list | stop <id> | upgrade <id> <image>]")
	}
	client.Transport = &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", socket)
	}}
	method := "GET"
	if b != nil {
		method = "POST"
	}
	req, e := http.NewRequest(method, "http://localhost"+route, bytes.NewReader(b))
	if e != nil {
		return e
	}
	req.Header.Set("Content-Type", "application/json")
	res, e := client.Do(req)
	if e != nil {
		return e
	}
	defer res.Body.Close()
	_, e = io.Copy(os.Stdout, res.Body)
	if e == nil && res.StatusCode >= 300 {
		return fmt.Errorf("control request: %s", res.Status)
	}
	return e
}
