package main

import (
	"context"
	"errors"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

type storageBucket struct {
	Bytes   int64 `json:"bytes"`
	Content bool  `json:"content"`
	Errors  int   `json:"errors"`
}
type fileKey struct{ volume, inode uint64 }

// The UI classifies sessions using live Core state. Aggregate only up to the
// directory depth that can influence its grouping, before crossing the socket.
func storageBucketPath(relative string) string {
	if relative == "." {
		return ""
	}
	parts := strings.SplitN(filepath.ToSlash(relative), "/", 5)
	depth := 2
	if len(parts) > 1 && (parts[0] == "apps-data" || parts[0] == "apps-runtime") && parts[1] == "owners" {
		depth = 4
	}
	return strings.Join(parts[:min(depth, len(parts))], "/")
}

func scanStorage(ctx context.Context, root string) (map[string]*storageBucket, error) {
	buckets := map[string]*storageBucket{}
	inodes := map[fileKey]struct{}{}
	err := filepath.WalkDir(root, func(name string, entry fs.DirEntry, err error) error {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if filepath.Base(name) == ".DS_Store" {
			if entry != nil && entry.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		relative, e := filepath.Rel(root, name)
		if e != nil {
			return e
		}
		key := storageBucketPath(relative)
		bucket := buckets[key]
		if bucket == nil {
			bucket = &storageBucket{}
			buckets[key] = bucket
		}
		if err == nil {
			var info os.FileInfo
			info, err = entry.Info()
			if err == nil {
				var allocation int64
				var identity fileKey
				var linked bool
				allocation, identity, linked, err = storageMetadata(name, info)
				if err == nil {
					if linked {
						if _, ok := inodes[identity]; ok {
							allocation = 0
						}
						inodes[identity] = struct{}{}
					}
					bucket.Bytes += allocation
					bucket.Content = bucket.Content || !info.IsDir()
				}
			}
		}
		if err != nil && (name == root || !(errors.Is(err, os.ErrNotExist) || errors.Is(err, syscall.ENOTDIR))) {
			bucket.Errors++
		}
		return nil
	})
	return buckets, err
}

func (s *service) storageUsage(w http.ResponseWriter, r *http.Request) {
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	http.NewResponseController(w).SetWriteDeadline(time.Time{})
	buckets, err := scanStorage(r.Context(), s.home)
	if err != nil {
		respond(w, 500, map[string]string{"code": "storage_scan_failed", "message": err.Error()})
		return
	}
	respond(w, 200, buckets)
}
