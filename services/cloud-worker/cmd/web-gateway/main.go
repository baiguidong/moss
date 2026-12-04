package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"sync"
	"syscall"
	"time"
)

func (g *gateway) syncTargets(ctx context.Context) {
	list, e := nodes(g.db)
	if e != nil {
		log.Print(e)
		return
	}
	parallel(list, func(n node) bool {
		if err := g.syncTarget(ctx, n); err != nil && ctx.Err() == nil {
			log.Printf("update target %s: %v", n.ID, err)
		}
		return true
	})
}
func serve(parent context.Context) error {
	ctx, cancel := context.WithCancel(parent)
	defer cancel()
	g, e := openGateway(ctx)
	if e != nil {
		return e
	}
	defer g.close()
	var wg sync.WaitGroup
	var servers []*http.Server
	errs := make(chan error, 4)
	defer func() {
		cancel()
		for _, srv := range servers {
			srv.Close()
		}
		wg.Wait()
	}()
	start := func(l net.Listener, h http.Handler) {
		srv := &http.Server{Handler: h, ReadHeaderTimeout: 10 * time.Second, BaseContext: func(net.Listener) context.Context { return ctx }}
		servers = append(servers, srv)
		wg.Add(1)
		go func() {
			defer wg.Done()
			if e := srv.Serve(l); e != nil && !errors.Is(e, http.ErrServerClosed) {
				errs <- e
			}
		}()
	}
	for _, s := range []struct {
		path    string
		limited bool
	}{{filepath.Join(stateDir(), "admin.sock"), false}, {os.Getenv("MOSS_WORKER_ADMIN_SOCKET"), true}} {
		if s.path == "" {
			continue
		}
		if e = os.Remove(s.path); e != nil && !os.IsNotExist(e) {
			return e
		}
		l, e := net.Listen("unix", s.path)
		if e != nil {
			return e
		}
		if e = os.Chmod(s.path, 0600); e != nil {
			l.Close()
			return e
		}
		start(l, g.admin(s.limited))
	}
	l, e := net.Listen("tcp", net.JoinHostPort(env("MOSS_WEB_HOST", "0.0.0.0"), env("MOSS_WEB_PORT", "43128")))
	if e != nil {
		return e
	}
	start(l, g)
	log.Printf("Gateway ready on %s", l.Addr())
	wg.Add(1)
	go func() {
		defer wg.Done()
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			g.syncTargets(ctx)
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
			}
		}
	}()
	heartbeat := time.NewTicker(4 * time.Second)
	defer heartbeat.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case e := <-errs:
			return e
		case now := <-heartbeat.C:
			res, e := g.db.Exec("UPDATE controller SET until=? WHERE id=1 AND owner=? AND until>=?", now.Add(15*time.Second).UnixMilli(), g.instance, now.UnixMilli())
			if e != nil {
				return e
			}
			if n, e := res.RowsAffected(); e != nil || n != 1 {
				return errors.New("controller lease lost")
			}
			g.expire()
		}
	}
}
func main() {
	var e error
	if len(os.Args) > 1 {
		e = cli(os.Args[1:])
	} else {
		ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
		defer stop()
		e = serve(ctx)
	}
	if e != nil {
		log.Fatal(e)
	}
}
