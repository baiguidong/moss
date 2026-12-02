//go:build darwin || linux

package main

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"syscall"
)

func privateDir(dir string) error {
	info, err := os.Lstat(dir)
	if err != nil {
		return err
	}
	if !info.IsDir() || int(info.Sys().(*syscall.Stat_t).Uid) != os.Getuid() || info.Mode().Perm()&0077 != 0 {
		return fmt.Errorf("expected private directory owned by current user: %s", dir)
	}
	return nil
}

func tryLock(file *os.File) error {
	err := syscall.Flock(int(file.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
	if errors.Is(err, syscall.EWOULDBLOCK) {
		return errBusy
	}
	return err
}

func localListener(dir, _ string) (net.Listener, string, error) {
	// A short, owner-only directory also works with deeply nested profile paths.
	if len(filepath.Join(dir, "api.sock")) > 100 {
		canonical, err := filepath.EvalSymlinks(dir)
		if err != nil {
			return nil, "", err
		}
		hash := sha256.Sum256([]byte(canonical))
		dir = fmt.Sprintf("/tmp/moss-hostd-%d-%x", os.Getuid(), hash[:12])
		if err := os.MkdirAll(dir, 0700); err != nil {
			return nil, "", err
		}
		if err := privateDir(dir); err != nil {
			return nil, "", err
		}
	}
	endpoint := filepath.Join(dir, "api.sock")
	if err := os.Remove(endpoint); err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, "", err
	}
	l, err := net.Listen("unix", endpoint)
	return l, endpoint, err
}
