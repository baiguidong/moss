package main

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"time"
)

// proper-lockfile uses an empty directory, refreshed at ten-second intervals.
func acquireOwner(ctx context.Context, root string, lost func()) (func(), error) {
	if err := os.MkdirAll(root, 0700); err != nil {
		return nil, err
	}
	path := filepath.Join(root, ".database-owner.lock")
	if err := os.Mkdir(path, 0700); err != nil {
		if !errors.Is(err, os.ErrExist) {
			return nil, err
		}
		st, err := os.Lstat(path)
		if err != nil {
			return nil, err
		}
		if !st.IsDir() || time.Since(st.ModTime()) <= 30*time.Second {
			return nil, errors.New("Moss Server or a database maintenance command is already running; stop it before continuing")
		}
		if err := os.Remove(path); err != nil {
			return nil, err
		}
		if err := os.Mkdir(path, 0700); err != nil {
			return nil, err
		}
	}
	dir, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	info, err := dir.Stat()
	if err != nil {
		dir.Close()
		return nil, err
	}
	owned := func() bool { v, e := os.Lstat(path); return e == nil && os.SameFile(v, info) }
	watch, cancel := context.WithCancel(ctx)
	done := make(chan struct{})
	go func() {
		defer close(done)
		ticker := time.NewTicker(10 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-watch.Done():
				return
			case now := <-ticker.C:
				if !owned() || os.Chtimes(path, now, now) != nil {
					lost()
					return
				}
			}
		}
	}()
	return func() {
		cancel()
		<-done
		if owned() {
			os.Remove(path)
		}
		dir.Close()
	}, nil
}
