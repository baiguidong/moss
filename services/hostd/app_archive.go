//go:build go1.25

package main

import (
	"archive/zip"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"
)

type archiveRequest struct {
	Archive     string `json:"archive"`
	Destination string `json:"destination"`
	Offline     bool   `json:"offline"`
}

func init() { unpackAppArchive = (*service).unpackArchive }

// Core allocates these private, single-use trees and removes them in its
// installation finally block. All paths in the ZIP are relative to this root.
func archiveDestination(home, destination string) (*os.Root, error) {
	base, leaf := destination, "."
	if name := filepath.Base(destination); name == "app" || name == "media" {
		base, leaf = filepath.Dir(destination), name
	}
	parent, name := filepath.Dir(base), filepath.Base(base)
	temp := strings.HasPrefix(name, "moss-app-install-") && sameInstallation(parent, os.TempDir()) && leaf != "media"
	app := filepath.Dir(parent)
	kit := leaf == "media" && strings.HasPrefix(name, "moss-market-app-") && filepath.Base(parent) == "offline-kits" &&
		appIDPattern.MatchString(filepath.Base(app)) && sameInstallation(filepath.Dir(app), filepath.Join(home, "apps"))
	if !temp && !kit {
		return nil, errors.New("invalid App archive staging directory")
	}
	st, err := os.Lstat(base)
	if err != nil || !st.IsDir() {
		return nil, errors.New("invalid App archive staging root")
	}
	root, err := os.OpenRoot(base)
	if err != nil {
		return nil, err
	}
	opened, err := root.Stat(".")
	if err != nil || !os.SameFile(st, opened) {
		root.Close()
		return nil, errors.New("App archive staging root changed")
	}
	if leaf == "." {
		return root, nil
	}
	defer root.Close()
	if err := root.Mkdir(leaf, 0700); err != nil && !errors.Is(err, os.ErrExist) {
		return nil, err
	}
	info, err := root.Lstat(leaf)
	if err != nil || !info.IsDir() {
		return nil, errors.New("invalid App archive staging child")
	}
	return root.OpenRoot(leaf)
}

func extractZip(ctx context.Context, root *os.Root, files []*zip.File, offline bool) error {
	maxFile, maxTotal := uint64(128<<20), uint64(512<<20)
	if offline {
		maxFile, maxTotal = 2<<30, 4<<30
	}
	if len(files) > 10000 {
		return errors.New("App archive exceeds installation limits")
	}
	seen := make(map[string]bool)
	for _, f := range files {
		if err := ctx.Err(); err != nil {
			return err
		}
		raw := strings.ReplaceAll(f.Name, "\\", "/")
		name := path.Clean(raw)
		local, err := filepath.Localize(name)
		if err != nil || name == "." || !filepath.IsLocal(local) || strings.Contains("/"+raw+"/", "/../") ||
			(len(name) >= 2 && name[1] == ':') || seen[name] {
			return fmt.Errorf("Unsafe or duplicate App archive path: %s", f.Name)
		}
		seen[name] = true
		unixMode := f.ExternalAttrs >> 16
		if unixMode&0170000 == 0120000 || f.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("Symbolic links are not allowed: %s", f.Name)
		}
		if f.UncompressedSize64 > maxFile || f.UncompressedSize64 > maxTotal {
			return errors.New("App archive exceeds installation limits")
		}
		maxTotal -= f.UncompressedSize64
		if strings.HasSuffix(raw, "/") {
			if err := root.MkdirAll(local, 0700); err != nil {
				return err
			}
			continue
		}
		if err := root.MkdirAll(filepath.Dir(local), 0700); err != nil {
			return err
		}
		mode := os.FileMode(0600)
		if unixMode&0111 != 0 {
			mode = 0700
		}
		if err := writeZipEntry(ctx, root, local, mode, f); err != nil {
			return err
		}
	}
	return nil
}

func writeZipEntry(ctx context.Context, root *os.Root, local string, mode os.FileMode, f *zip.File) error {
	input, err := f.Open()
	if err != nil {
		return err
	}
	defer input.Close()
	output, err := root.OpenFile(local, os.O_WRONLY|os.O_CREATE|os.O_EXCL, mode)
	if err != nil {
		return err
	}
	n, err := io.CopyN(output, input, int64(f.UncompressedSize64)+1)
	closeErr := output.Close()
	if err != io.EOF || n != int64(f.UncompressedSize64) {
		if err != nil && err != io.EOF {
			return err
		}
		return errors.New("App archive entry size changed")
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	return closeErr
}

func (s *service) unpackArchive(w http.ResponseWriter, r *http.Request) {
	var q archiveRequest
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32768))
	if dec.Decode(&q) != nil || dec.Decode(new(any)) != io.EOF || !filepath.IsAbs(q.Archive) || !filepath.IsAbs(q.Destination) {
		respond(w, 400, map[string]string{"code": "invalid_archive"})
		return
	}
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	http.NewResponseController(w).SetWriteDeadline(time.Time{})
	reader, err := zip.OpenReader(q.Archive)
	if err == nil {
		defer reader.Close()
		// yauzl decodes non-UTF-8 and Info-ZIP Unicode names. Hand the whole
		// archive to it before creating any files when those names are present.
		for _, f := range reader.File {
			if f.NonUTF8 || hasUnicodePath(f.Extra) {
				respond(w, 200, map[string]bool{"extracted": false})
				return
			}
		}
		var root *os.Root
		root, err = archiveDestination(s.home, q.Destination)
		if err == nil {
			defer root.Close()
			err = extractZip(r.Context(), root, reader.File, q.Offline)
		}
	}
	if err != nil {
		respond(w, 400, map[string]string{"code": "app_archive_failed", "message": err.Error()})
		return
	}
	respond(w, 200, map[string]bool{"extracted": true})
}

func hasUnicodePath(extra []byte) bool {
	for len(extra) >= 4 {
		if extra[0] == 0x75 && extra[1] == 0x70 {
			return true
		}
		n := 4 + int(binary.LittleEndian.Uint16(extra[2:4]))
		if n > len(extra) {
			break
		}
		extra = extra[n:]
	}
	return false
}
