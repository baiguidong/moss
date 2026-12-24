//go:build go1.24

package main

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
)

func init() { appCatalog = (*service).catalogSnapshot }

type catalogItem struct {
	ID      string `json:"id"`
	Version string `json:"version"`
	Present bool   `json:"present"`
}

// Only probe display metadata. The SDK still validates the manifest and the
// runtime independently verifies the package before executing any code.
func (s *service) catalogSnapshot(w http.ResponseWriter, r *http.Request) {
	var items []catalogItem
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	if dec.Decode(&items) != nil || dec.Decode(new(any)) != io.EOF || len(items) > 4096 {
		respond(w, 400, map[string]string{"code": "invalid_catalog"})
		return
	}
	root, err := os.OpenRoot(filepath.Join(s.home, "apps"))
	if err != nil {
		respond(w, 503, map[string]string{"code": "catalog_unavailable"})
		return
	}
	defer root.Close()
	s.installMu.Lock()
	result := make([]catalogItem, 0, len(items))
	for _, item := range items {
		if r.Context().Err() != nil {
			break
		}
		if !appIDPattern.MatchString(item.ID) || !filepath.IsLocal(item.ID) || filepath.Base(item.ID) != item.ID || item.ID == "." {
			continue
		}
		var current struct {
			Version string `json:"version"`
		}
		name := filepath.Join(item.ID, "current.json")
		info, err := root.Lstat(name)
		if err == nil {
			if !info.Mode().IsRegular() || info.Size() > 65536 {
				continue
			}
			f, err := root.Open(name)
			if err != nil {
				continue
			}
			data, err := io.ReadAll(io.LimitReader(f, 65537))
			f.Close()
			if err != nil || json.Unmarshal(data, &current) != nil {
				continue
			}
			if current.Version != "" {
				item.Version = current.Version
			}
		} else if !os.IsNotExist(err) {
			continue
		}
		if fullVersion(item.Version) == "" || !filepath.IsLocal(item.Version) || filepath.Base(item.Version) != item.Version {
			continue
		}
		info, err = root.Lstat(filepath.Join(item.ID, "versions", item.Version, "app.moss.json"))
		if err != nil && !os.IsNotExist(err) {
			continue
		}
		item.Present = err == nil && info.Mode().IsRegular()
		result = append(result, item)
	}
	s.installMu.Unlock()
	respond(w, 200, result)
}
