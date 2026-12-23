package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"flag"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"
)

var enrichCounters func(*processRow)

var version = "dev"
var errBusy = errors.New("service already running")
var runAppVideoSurface func(args []string) error

func run(home string, idle time.Duration) error {
	if home == "" || idle <= 0 {
		return errors.New("a profile directory and positive idle timeout are required")
	}
	dir := filepath.Join(home, "hostd")
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	dir, err := filepath.Abs(dir)
	if err != nil {
		return err
	}
	if err := privateDir(dir); err != nil {
		return err
	}
	lock, err := os.OpenFile(filepath.Join(dir, "service.lock"), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer lock.Close()
	if err := tryLock(lock); err != nil {
		return err
	}

	var nonce [16]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return err
	}
	instance := hex.EncodeToString(nonce[:])
	listener, endpoint, err := localListener(dir, instance)
	if err != nil {
		return err
	}
	defer listener.Close()
	// The lock holder alone publishes and removes discovery state.
	file := filepath.Join(dir, "endpoint")
	tmp := file + ".tmp"
	defer os.Remove(tmp)
	if err := os.WriteFile(tmp, []byte(endpoint), 0600); err != nil {
		return err
	}
	if err := os.Rename(tmp, file); err != nil {
		return err
	}
	defer os.Remove(file)

	jobs, err := newJobStore(filepath.Join(dir, "jobs"))
	if err != nil {
		return err
	}
	closed := make(chan struct{})
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	binary, err := os.Stat(exe)
	if err != nil {
		return err
	}
	s := &service{home: filepath.Dir(dir), binary: binary, retire: make(chan struct{}), handoffPath: filepath.Join(dir, "update-handoff.json"), jobs: jobs, closed: closed, instance: instance, sample: sampleProcesses, enrich: enrichCounters, hosts: make(map[string]*hostScope), lastUse: time.Now()}
	if recoverAppInstall != nil {
		if err := recoverAppInstall(s); err != nil {
			fmt.Fprintln(os.Stderr, "Pending App installation requires recovery:", err)
		}
	}
	server := &http.Server{Handler: s.routes(), ReadHeaderTimeout: 3 * time.Second, WriteTimeout: 10 * time.Second, IdleTimeout: 5 * time.Second, MaxHeaderBytes: 8192}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go s.startCollector(ctx, idle)
	done := make(chan error, 1)
	go func() { done <- server.Serve(listener) }()
	tick := time.NewTicker(min(time.Second, idle))
	defer tick.Stop()
	gc := time.NewTicker(time.Hour)
	defer gc.Stop()
	for {
		select {
		case err := <-done:
			return err
		case <-gc.C:
			jobs.prune()
			continue
		case <-s.retire:
		case <-ctx.Done():
		case <-tick.C:
			if !s.expire(idle) {
				continue
			}
		}
		close(closed)
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "app-video-surface" && runAppVideoSurface != nil {
		if err := runAppVideoSurface(os.Args[2:]); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	home := flag.String("home", os.Getenv("MOSS_HOME"), "Moss profile directory")
	idle := flag.Duration("idle", time.Minute, "expire targets and exit after this duration without registrations")
	flag.Parse()
	if err := run(*home, *idle); err != nil && !errors.Is(err, errBusy) {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
