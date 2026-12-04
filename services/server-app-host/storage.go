package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"time"
)

var digestPattern = regexp.MustCompile("^[a-f0-9]{64}$")

type artifact struct {
	URL    string
	Size   int64
	SHA256 string
}

func (a artifact) validate() error {
	u, err := url.Parse(a.URL)
	if err != nil || (!(u.Scheme == "https" && u.Host != "") && a.URL != "moss-upload:"+a.SHA256) || !digestPattern.MatchString(a.SHA256) || a.Size < 1 || a.Size > 10<<20 {
		return errors.New("invalid Node package declaration")
	}
	return nil
}
func limitedRead(r io.Reader, limit int64) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(r, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, errors.New("response exceeds declared size")
	}
	return data, nil
}

// Existing catalog archives contain only server.mjs. Self-contained imports also carry release.json.
func readPackage(wire []byte) ([]byte, json.RawMessage, error) {
	archive, err := zip.NewReader(bytes.NewReader(wire), int64(len(wire)))
	if err != nil || len(archive.File) < 1 || len(archive.File) > 2 {
		return nil, nil, errors.New("ZIP 根目录应包含 server.mjs，可附带 release.json")
	}
	var entry, manifest []byte
	for _, f := range archive.File {
		var target *[]byte
		var limit int64
		switch f.Name {
		case "server.mjs":
			target, limit = &entry, 8<<20
		case "release.json":
			target, limit = &manifest, 64<<10
		default:
			return nil, nil, errors.New("安装包包含不支持的文件")
		}
		if *target != nil || !f.Mode().IsRegular() || f.UncompressedSize64 == 0 || f.UncompressedSize64 > uint64(limit) {
			return nil, nil, errors.New("安装包文件重复、为空或超出大小限制")
		}
		r, err := f.Open()
		if err != nil {
			return nil, nil, err
		}
		*target, err = limitedRead(r, limit)
		r.Close()
		if err != nil {
			return nil, nil, err
		}
	}
	if len(entry) == 0 || (manifest != nil && !json.Valid(manifest)) {
		return nil, nil, errors.New("缺少 server.mjs 或 release.json 格式无效")
	}
	return entry, manifest, nil
}
func unpack(a artifact, wire []byte) ([]byte, error) {
	sum := sha256.Sum256(wire)
	if int64(len(wire)) != a.Size || hex.EncodeToString(sum[:]) != a.SHA256 {
		return nil, errors.New("package checksum or size mismatch")
	}
	entry, _, err := readPackage(wire)
	return entry, err
}

func (h *host) importPackage(w http.ResponseWriter, r *http.Request) {
	wire, err := limitedRead(r.Body, 10<<20)
	if err != nil {
		http.Error(w, "ZIP 最大为 10 MiB", 413)
		return
	}
	_, manifest, err := readPackage(wire)
	if err != nil {
		http.Error(w, err.Error(), 400)
		return
	}
	sum := sha256.Sum256(wire)
	hash := hex.EncodeToString(sum[:])
	dir := filepath.Join(h.root, "imports")
	if err = os.MkdirAll(dir, 0700); err == nil {
		var tmp *os.File
		tmp, err = os.CreateTemp(dir, ".upload-")
		if err == nil {
			defer os.Remove(tmp.Name())
			_, err = tmp.Write(wire)
			err = errors.Join(err, tmp.Close())
			if err == nil {
				err = os.Rename(tmp.Name(), filepath.Join(dir, hash+".zip"))
			}
		}
	}
	if err != nil {
		http.Error(w, "安装包保存失败", 500)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(object{"sha256": hash, "size": len(wire), "manifest": manifest})
}
func (h *host) packageBytes(ctx context.Context, a artifact) ([]byte, error) {
	f, err := os.Open(filepath.Join(h.root, "imports", a.SHA256+".zip"))
	if err == nil {
		defer f.Close()
		return limitedRead(f, a.Size)
	}
	if !errors.Is(err, os.ErrNotExist) || a.URL == "moss-upload:"+a.SHA256 {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, "GET", a.URL, nil)
	if err != nil {
		return nil, err
	}
	res, err := h.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("package download HTTP %d", res.StatusCode)
	}
	return limitedRead(res.Body, a.Size)
}
func (h *host) stage(ctx context.Context, a artifact) (string, error) {
	if err := a.validate(); err != nil {
		return "", err
	}
	root := filepath.Join(h.root, "packages")
	dir := filepath.Join(root, a.SHA256)
	if f, err := os.Stat(filepath.Join(dir, "server.mjs")); err == nil && f.Mode().IsRegular() {
		return dir, nil
	} else if err != nil && !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	ctx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()
	b, err := h.packageBytes(ctx, a)
	if err != nil {
		return "", err
	}
	entry, err := unpack(a, b)
	if err != nil {
		return "", err
	}
	if err = os.MkdirAll(root, 0755); err != nil {
		return "", err
	}
	tmp, err := os.MkdirTemp(root, a.SHA256+"-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(tmp)
	if err = os.WriteFile(filepath.Join(tmp, "server.mjs"), entry, 0444); err != nil {
		return "", err
	}
	if err = os.Chmod(tmp, 0755); err != nil {
		return "", err
	}
	return dir, os.Rename(tmp, dir)
}

// The first two fields match switch.json written by the Node host.
type snapshot struct {
	Backup     string    `json:"backup"`
	To         string    `json:"to"`
	Revision   int64     `json:"revision,omitempty"`
	PreparedAt time.Time `json:"preparedAt,omitempty"`
}
type storage struct{ data, backups, journal string }

func appStorage(root, id string) storage {
	backups := filepath.Join(root, "backups", id)
	return storage{filepath.Join(root, "data", id), backups, filepath.Join(backups, "switch.json")}
}
func (s storage) pending() (*snapshot, error) {
	b, err := os.ReadFile(s.journal)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var record snapshot
	if err = json.Unmarshal(b, &record); err != nil {
		return nil, err
	}
	if filepath.Dir(filepath.Clean(record.Backup)) != s.backups || !digestPattern.MatchString(record.To) {
		return nil, errors.New("invalid upgrade journal")
	}
	return &record, nil
}

// GNU cp in the platform image preserves workload ownership, modes, links and timestamps.
func coldCopy(ctx context.Context, src, dest string) error {
	out, err := exec.CommandContext(ctx, "cp", "-aT", "--reflink=auto", "--", src, dest).CombinedOutput()
	if err != nil {
		return fmt.Errorf("copy application data: %w: %.256s", err, out)
	}
	return nil
}
func (s storage) backup(ctx context.Context, from, to string, revision int64) error {
	if !digestPattern.MatchString(from) {
		return errors.New("invalid installed digest")
	}
	if err := os.MkdirAll(s.backups, 0700); err != nil {
		return err
	}
	dir, err := os.MkdirTemp(s.backups, from+"-")
	if err != nil {
		return err
	}
	if err = coldCopy(ctx, s.data, dir); err != nil {
		_ = os.RemoveAll(dir)
		return err
	}
	b, err := json.Marshal(snapshot{dir, to, revision, time.Now().UTC()})
	if err != nil {
		return err
	}
	if err = os.WriteFile(s.journal+".tmp", b, 0600); err != nil {
		return err
	}
	return os.Rename(s.journal+".tmp", s.journal)
}
func (s storage) restore(ctx context.Context, record *snapshot) error {
	restored, err := os.MkdirTemp(s.backups, "restore-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(restored)
	if err = coldCopy(ctx, record.Backup, restored); err != nil {
		return err
	}
	rejected, err := os.MkdirTemp(s.backups, "rejected-")
	if err != nil {
		return err
	}
	// os.Rename rejects an existing destination directory on Unix. The random
	// name is under the host-only backups directory, so it is safe to reserve it first.
	if err = os.Remove(rejected); err != nil {
		return err
	}
	if err = os.Rename(s.data, rejected); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if err = os.Rename(restored, s.data); err != nil {
		return err
	}
	return os.Remove(s.journal)
}
