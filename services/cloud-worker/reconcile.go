package main

import (
	"context"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

// The private socket keeps the maintenance trigger out of the node's public API.
func scheduleChecks(ctx context.Context) {
	dir := os.Getenv("MOSS_CLOUD_STATE")
	if dir == "" {
		dir = "/state"
	}
	socket := filepath.Join(dir, "admin.sock")
	transport := &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", socket)
	}}
	defer transport.CloseIdleConnections()
	client := &http.Client{Transport: transport}
	for {
		if _, err := os.Stat(socket); err == nil {
			req, err := http.NewRequestWithContext(ctx, http.MethodPost, "http://localhost/reconcile", nil)
			if err != nil {
				return
			}
			res, err := client.Do(req)
			if err != nil {
				if ctx.Err() == nil {
					log.Printf("release check: %v", err)
				}
			} else {
				body, _ := io.ReadAll(io.LimitReader(res.Body, 2048))
				res.Body.Close()
				if res.StatusCode != http.StatusOK {
					log.Printf("release check: %s %s", res.Status, body)
				}
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Minute):
		}
	}
}
