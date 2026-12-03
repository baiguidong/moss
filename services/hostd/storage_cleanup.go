//go:build go1.25

package main

import (
	"errors"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

func init() { clearProfileCaches = (*service).clearCaches }

type cacheRemoval struct {
	Removed      []string `json:"removed"`
	DeletedBytes int64    `json:"deletedBytes"`
	Failed       int      `json:"failed"`
}

func (s *service) clearCaches(w http.ResponseWriter, r *http.Request) {
	if !s.cleanMu.TryLock() {
		respond(w, 409, map[string]string{"code": "cleanup_busy", "message": "缓存清理正在进行中。"})
		return
	}
	defer s.cleanMu.Unlock()
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	http.NewResponseController(w).SetWriteDeadline(time.Time{})
	root, err := os.OpenRoot(s.home)
	if err != nil {
		respond(w, 500, map[string]string{"code": "profile_unavailable"})
		return
	}
	defer root.Close()
	result := cacheRemoval{Removed: []string{}}
	for _, name := range []string{"app-authoring-previews", "cloud-transfers", "expert-hub", "server", "cache", ".cache", "caches", "browser-binaries", "whisper-models", "mcp/python", "app-market/catalog-v1.json"} {
		if r.Context().Err() != nil {
			return
		}
		if err := removeProfileCache(root, filepath.FromSlash(name), &result); err != nil {
			result.Failed++
		}
	}
	respond(w, 200, result)
}

func removeProfileCache(root *os.Root, name string, result *cacheRemoval) error {
	parent := root
	base := filepath.Dir(name)
	if base != "." {
		st, err := root.Lstat(base)
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		if err != nil {
			return err
		}
		if !st.IsDir() {
			return errors.New("invalid cache parent")
		}
		parent, err = root.OpenRoot(base)
		if err != nil {
			return err
		}
		defer parent.Close()
		opened, err := parent.Stat(".")
		if err != nil || !os.SameFile(opened, st) {
			return errors.New("cache parent changed")
		}
	}
	leaf := filepath.Base(name)
	st, err := parent.Lstat(leaf)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	var bytes int64
	if st.Mode()&os.ModeSymlink == 0 {
		deadline := time.Now().Add(15 * time.Second)
		count := 0
		fs.WalkDir(parent.FS(), leaf, func(name string, d fs.DirEntry, err error) error {
			count++
			if count > 200000 || time.Now().After(deadline) {
				return fs.SkipAll
			}
			if err == nil && d.Type().IsRegular() {
				if st, err := parent.Lstat(filepath.FromSlash(name)); err == nil && st.Mode().IsRegular() {
					bytes += st.Size()
				}
			}
			return nil
		})
	}
	if err := parent.RemoveAll(leaf); err != nil {
		return err
	}
	result.DeletedBytes += bytes
	result.Removed = append(result.Removed, name)
	return nil
}
