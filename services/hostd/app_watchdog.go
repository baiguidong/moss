package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net"
	"sync"
	"time"
)

type appHeartbeat struct {
	Interval int `json:"interval"`
	Timeout  int `json:"timeout"`
}

type appWatchdog struct {
	mu   sync.Mutex
	last time.Time
	once sync.Once
}

// Start only after the Core accepts service.ready. A suspended service gets a
// fresh response window, matching createAppWatchdog in the App runtime.
func (a *appWatchdog) start(ctx context.Context, settings appHeartbeat, q appLaunch, conn net.Conn, expired func()) {
	if settings.Interval < 1 || settings.Timeout < 1 || settings.Interval > 86400000 || settings.Timeout > 86400000 {
		return
	}
	a.once.Do(func() {
		a.refresh()
		go func() {
			interval := time.Duration(settings.Interval) * time.Millisecond
			timeout := time.Duration(settings.Timeout) * time.Millisecond
			ticker := time.NewTicker(interval)
			defer ticker.Stop()
			previous := time.Now()
			for {
				select {
				case <-ctx.Done():
					return
				case <-ticker.C:
				}
				now := time.Now()
				if now.Sub(previous) > interval*2 {
					a.refresh()
				}
				previous = now
				a.mu.Lock()
				late := now.Sub(a.last) >= timeout
				a.mu.Unlock()
				if late {
					expired()
					return
				}
				var id [16]byte
				if _, err := rand.Read(id[:]); err != nil {
					return
				}
				message := map[string]any{"type": "service.ping", "id": hex.EncodeToString(id[:]), "version": 1, "timestamp": now.UnixMilli(), "payload": map[string]any{"launchToken": q.Token, "generation": q.Generation}}
				if err := json.NewEncoder(conn).Encode(message); err != nil {
					return
				}
			}
		}()
	})
}
func (a *appWatchdog) refresh() { a.mu.Lock(); a.last = time.Now(); a.mu.Unlock() }
