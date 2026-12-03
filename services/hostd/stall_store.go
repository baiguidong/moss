package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
)

var stallName = regexp.MustCompile(`^[0-9]{13}-[a-f0-9-]{36}\.json$`)

func stallFiles(dir string) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	names := []string{}
	for _, entry := range entries {
		if entry.Type().IsRegular() && stallName.MatchString(entry.Name()) {
			names = append(names, entry.Name())
		}
	}
	sort.Sort(sort.Reverse(sort.StringSlice(names)))
	return names, nil
}

func (s *service) stallRecords(w http.ResponseWriter, r *http.Request) {
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	s.stallMu.Lock()
	defer s.stallMu.Unlock()
	dir := filepath.Join(s.home, "stall-diagnostics")
	if r.Method == http.MethodPut {
		id := r.PathValue("id")
		var entry json.RawMessage
		d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 128<<10))
		if !stallName.MatchString(id) || d.Decode(&entry) != nil || d.Decode(new(any)) != io.EOF || len(entry) == 0 || entry[0] != '{' {
			respond(w, 400, map[string]string{"code": "invalid_stall_record"})
			return
		}
		if err := os.MkdirAll(dir, 0700); err != nil {
			respond(w, 500, map[string]string{"code": "stall_write_failed"})
			return
		}
		// Unique temporary files allow legacy desktops to write other records safely.
		f, err := os.CreateTemp(dir, ".record-*")
		if err == nil {
			defer os.Remove(f.Name())
			_, err = f.Write(entry)
			closeErr := f.Close()
			if err == nil {
				err = closeErr
			}
			if err == nil {
				err = os.Rename(f.Name(), filepath.Join(dir, id))
			}
		}
		if err != nil {
			respond(w, 500, map[string]string{"code": "stall_write_failed"})
			return
		}
	}
	names, err := stallFiles(dir)
	if err != nil {
		respond(w, 500, map[string]string{"code": "stall_read_failed"})
		return
	}
	if r.Method == http.MethodPut {
		for _, name := range names[min(100, len(names)):] {
			if err := os.Remove(filepath.Join(dir, name)); err != nil && !errors.Is(err, os.ErrNotExist) {
				respond(w, 500, map[string]string{"code": "stall_prune_failed"})
				return
			}
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	respond(w, 200, names[:min(100, len(names))])
}

// The Core filters legacy records against its current method allowlist before
// export. Compress only the reviewed export fields, never the raw log folder.
func (s *service) stallBundle(w http.ResponseWriter, r *http.Request) {
	var q struct {
		Summary string `json:"summary"`
		Events  string `json:"events"`
	}
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<20))
	if d.Decode(&q) != nil || d.Decode(new(any)) != io.EOF || !json.Valid([]byte(q.Events)) {
		respond(w, 400, map[string]string{"code": "invalid_stall_export"})
		return
	}
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	for _, item := range []struct{ name, text string }{{"summary.txt", q.Summary}, {"events.json", q.Events}} {
		f, err := z.Create(item.name)
		if err == nil {
			_, err = io.WriteString(f, item.text)
		}
		if err != nil {
			respond(w, 500, map[string]string{"code": "stall_export_failed"})
			return
		}
	}
	if err := z.Close(); err != nil {
		respond(w, 500, map[string]string{"code": "stall_export_failed"})
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Cache-Control", "no-store")
	w.Write(buf.Bytes())
}
