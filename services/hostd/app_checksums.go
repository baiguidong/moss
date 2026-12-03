package main

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

// Match createPackageChecksums, including its independent default limits.
func appChecksums(ctx context.Context, root string) (map[string]string, error) {
	const maxFileBytes = 128 << 20
	const maxPackageBytes = 512 << 20
	const maxFiles = 10000
	sums := make(map[string]string)
	var total int64
	count := 0
	err := filepath.WalkDir(root, func(name string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		rel, err := filepath.Rel(root, name)
		if err != nil {
			return err
		}
		rel = filepath.ToSlash(rel)
		if entry.Type()&os.ModeSymlink != 0 {
			return fmt.Errorf("Symbolic links are not allowed: %s", rel)
		}
		if entry.IsDir() {
			return nil
		}
		info, err := entry.Info()
		if err != nil {
			return err
		}
		if !info.Mode().IsRegular() || rel == "." {
			return fmt.Errorf("Unsupported package entry: %s", rel)
		}
		if info.Size() > maxFileBytes {
			return fmt.Errorf("Package file is too large: %s", rel)
		}
		total += info.Size()
		if total > maxPackageBytes {
			return errors.New("App package exceeds the total size limit")
		}
		count++
		if count > maxFiles {
			return errors.New("App package contains too many files")
		}
		if rel == "checksums.json" || rel == "app-signature.json" {
			return nil
		}
		file, err := os.Open(name)
		if err != nil {
			return err
		}
		defer file.Close()
		current, err := file.Stat()
		if err != nil {
			return err
		}
		if !os.SameFile(info, current) {
			return fmt.Errorf("Package file changed: %s", rel)
		}
		h := sha256.New()
		n, err := io.Copy(h, io.LimitReader(file, info.Size()+1))
		if err != nil {
			return err
		}
		if n != info.Size() {
			return fmt.Errorf("Package file changed: %s", rel)
		}
		sums[rel] = "sha256-" + base64.StdEncoding.EncodeToString(h.Sum(nil))
		return nil
	})
	return sums, err
}

func (s *service) checksumAppPackage(w http.ResponseWriter, r *http.Request) {
	var q struct {
		Root string `json:"root"`
	}
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384))
	if d.Decode(&q) != nil || d.Decode(new(any)) != io.EOF || !filepath.IsAbs(q.Root) {
		respond(w, 400, map[string]string{"code": "invalid_package_path"})
		return
	}
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	http.NewResponseController(w).SetWriteDeadline(time.Time{})
	sums, err := appChecksums(r.Context(), q.Root)
	if err != nil {
		respond(w, 422, map[string]string{"code": "invalid_package", "message": err.Error()})
		return
	}
	respond(w, 200, sums)
}
