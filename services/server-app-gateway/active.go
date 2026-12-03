package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"sync"
)

type callKey struct {
	binding [32]byte
	id      string
}
type activeCalls struct {
	mu     sync.Mutex
	calls  map[callKey]context.CancelFunc
	counts map[[2]string]int
}

func (a *activeCalls) start(ctx context.Context, token string, id json.RawMessage, org, user string) (context.Context, func(), error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.calls == nil {
		a.calls = make(map[callKey]context.CancelFunc)
		a.counts = make(map[[2]string]int)
	}
	tenant, employee := [2]string{org, ""}, [2]string{org, user}
	if a.counts[tenant] >= 64 || a.counts[employee] >= 8 {
		return nil, nil, errors.New("concurrency limit")
	}
	key := callKey{sha256.Sum256([]byte(token)), string(id)}
	if _, exists := a.calls[key]; exists && len(id) > 0 {
		return nil, nil, errors.New("request already active")
	}
	child, cancel := context.WithCancel(ctx)
	if len(id) > 0 {
		a.calls[key] = cancel
	}
	a.counts[tenant]++
	a.counts[employee]++
	return child, func() {
		cancel()
		a.mu.Lock()
		defer a.mu.Unlock()
		if len(id) > 0 {
			delete(a.calls, key)
		}
		for _, k := range [][2]string{tenant, employee} {
			a.counts[k]--
			if a.counts[k] == 0 {
				delete(a.counts, k)
			}
		}
	}, nil
}
func (a *activeCalls) cancel(token string, id json.RawMessage) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if cancel := a.calls[callKey{sha256.Sum256([]byte(token)), string(id)}]; cancel != nil {
		cancel()
	}
}
