package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha512"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

type updateTransfer struct {
	Part   string `json:"part"`
	Base   string `json:"base"`
	Size   int64  `json:"size"`
	Digest string `json:"sha512"`
	OldMap int    `json:"oldMapBytes"`
	NewMap int    `json:"newMapBytes"`
}
type updateBlocks struct {
	Name      *string  `json:"name"`
	Offset    *int64   `json:"offset"`
	Sizes     []int64  `json:"sizes"`
	Checksums []string `json:"checksums"`
}
type updateSpan struct {
	copy       bool
	start, end int64
}

func readUpdateBlocks(r io.Reader, compressed int, size int64) (updateBlocks, error) {
	var m struct {
		Version string         `json:"version"`
		Files   []updateBlocks `json:"files"`
	}
	data := make([]byte, compressed)
	if _, err := io.ReadFull(r, data); err != nil {
		return updateBlocks{}, err
	}
	zr, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return updateBlocks{}, err
	}
	defer zr.Close()
	raw, err := io.ReadAll(io.LimitReader(zr, (16<<20)+1))
	invalid := errors.New("更新分块表与安装包不匹配。")
	if err != nil || len(raw) > 16<<20 || json.Unmarshal(raw, &m) != nil || m.Version != "2" || len(m.Files) != 1 {
		return updateBlocks{}, invalid
	}
	f := m.Files[0]
	if f.Offset == nil || *f.Offset != 0 || f.Sizes == nil || f.Checksums == nil || len(f.Sizes) != len(f.Checksums) {
		return updateBlocks{}, invalid
	}
	var total int64
	for i, n := range f.Sizes {
		if n <= 0 || n > size-total || f.Checksums[i] == "" {
			return updateBlocks{}, invalid
		}
		total += n
	}
	if total != size {
		return updateBlocks{}, invalid
	}
	return f, nil
}

// Match electron-updater's computeOperations: first checksum wins, matching
// sizes are required, and only consecutive spans of the same kind are merged.
func updatePlan(old, next updateBlocks) ([]updateSpan, int64, error) {
	if (old.Name == nil) != (next.Name == nil) || (old.Name != nil && *old.Name != *next.Name) {
		return nil, 0, errors.New("新旧更新分块表的文件名不匹配。")
	}
	byHash := make(map[string]updateSpan, len(old.Sizes))
	var offset, total int64
	for i, n := range old.Sizes {
		key := old.Checksums[i]
		if _, ok := byHash[key]; !ok {
			byHash[key] = updateSpan{true, offset, offset + n}
		}
		offset += n
	}
	offset = 0
	var ops []updateSpan
	for i, n := range next.Sizes {
		op, ok := byHash[next.Checksums[i]]
		if !ok || op.end-op.start != n {
			op = updateSpan{false, offset, offset + n}
			total += n
		}
		if last := len(ops) - 1; last >= 0 && ops[last].copy == op.copy && ops[last].end == op.start {
			ops[last].end = op.end
		} else {
			ops = append(ops, op)
		}
		offset += n
	}
	return ops, total, nil
}

func openUpdateFile(path string) (*os.File, os.FileInfo, error) {
	info, err := os.Lstat(path)
	if err != nil {
		return nil, nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, nil, errors.New("安装包已丢失或大小不匹配，请重新下载。")
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, nil, err
	}
	opened, err := f.Stat()
	if err != nil || !os.SameFile(info, opened) {
		f.Close()
		return nil, nil, errors.New("安装包已发生变化。")
	}
	return f, opened, nil
}

type transferEvent func(any) error

func (q updateTransfer) assemble(ctx context.Context, r io.Reader, send transferEvent) (bool, error) {
	total := q.Size
	ops := []updateSpan{{false, 0, total}}
	var base *os.File
	if q.Base != "" {
		f, info, err := openUpdateFile(q.Base)
		if err != nil {
			return false, err
		}
		defer f.Close()
		base = f
		old, err := readUpdateBlocks(r, q.OldMap, info.Size())
		if err != nil {
			return false, err
		}
		next, err := readUpdateBlocks(r, q.NewMap, q.Size)
		if err != nil {
			return false, err
		}
		ops, total, err = updatePlan(old, next)
		if err != nil {
			return false, err
		}
		if total == q.Size {
			return false, nil
		}
	}
	if err := send(map[string]int64{"total": total}); err != nil {
		return false, err
	}
	out, err := os.OpenFile(q.Part, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return false, err
	}
	keep := false
	defer func() {
		out.Close()
		if !keep {
			os.Remove(q.Part)
		}
	}()
	hash := sha512.New()
	writer := io.MultiWriter(out, hash)
	buf := make([]byte, 256<<10)
	lastTouch := time.Now()
	for _, op := range ops {
		if err := ctx.Err(); err != nil {
			return false, err
		}
		length := op.end - op.start
		var source io.Reader = r
		if op.copy {
			source = io.NewSectionReader(base, op.start, length)
		} else {
			if err := send(map[string]int64{"start": op.start, "end": op.end}); err != nil {
				return false, err
			}
		}
		for length > 0 {
			if err := ctx.Err(); err != nil {
				return false, err
			}
			n, err := io.ReadFull(source, buf[:min(int64(len(buf)), length)])
			if err != nil {
				return false, err
			}
			if _, err = writer.Write(buf[:n]); err != nil {
				return false, err
			}
			length -= int64(n)
			if op.copy && time.Since(lastTouch) >= time.Second {
				if err := send(map[string]bool{"copying": true}); err != nil {
					return false, err
				}
				lastTouch = time.Now()
			}
		}
	}
	if base64.StdEncoding.EncodeToString(hash.Sum(nil)) != q.Digest {
		return false, errors.New("安装包大小或 SHA-512 校验失败，请重新下载。")
	}
	if err := out.Close(); err != nil {
		return false, err
	}
	keep = true
	return true, nil
}

// Refresh the idle deadline on actual input reads. A stopped client cannot
// hold the service alive indefinitely, and a large active transfer can finish.
type updateBody struct {
	io.Reader
	controller *http.ResponseController
	expires    time.Time
}

func (b *updateBody) Read(p []byte) (int, error) {
	if time.Until(b.expires) < 55*time.Second {
		b.expires = time.Now().Add(60 * time.Second)
		b.controller.SetReadDeadline(b.expires)
	}
	return b.Reader.Read(p)
}

var updatePartName = regexp.MustCompile("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\\.part$")

func (s *service) transferUpdate(w http.ResponseWriter, r *http.Request) {
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	ctl := http.NewResponseController(w)
	if err := ctl.EnableFullDuplex(); err != nil {
		respond(w, 500, map[string]string{"code": "duplex_unavailable"})
		return
	}
	ctl.SetReadDeadline(time.Now().Add(60 * time.Second))
	reader := bufio.NewReaderSize(&updateBody{Reader: r.Body, controller: ctl}, 32<<10)
	header, err := reader.ReadSlice('\n')
	var q updateTransfer
	if err != nil || json.Unmarshal(header, &q) != nil || !filepath.IsAbs(q.Part) || !updatePartName.MatchString(filepath.Base(q.Part)) || q.Size <= 0 || q.Size > 1<<53-1 || !sha512Pattern.MatchString(q.Digest) ||
		q.OldMap < 0 || q.NewMap < 0 || q.OldMap > maxUpdateMetadata || q.NewMap > maxUpdateMetadata || (q.Base == "" && (q.OldMap != 0 || q.NewMap != 0)) || (q.Base != "" && (!filepath.IsAbs(q.Base) || q.OldMap == 0 || q.NewMap == 0)) {
		respond(w, 400, map[string]string{"code": "invalid_transfer"})
		return
	}
	w.Header().Set("Content-Type", "application/x-ndjson")
	w.Header().Set("Cache-Control", "no-store")
	send := func(event any) error {
		ctl.SetWriteDeadline(time.Now().Add(10 * time.Second))
		if err := json.NewEncoder(w).Encode(event); err != nil {
			return err
		}
		return ctl.Flush()
	}
	complete, err := q.assemble(r.Context(), reader, send)
	if err != nil {
		send(map[string]string{"error": err.Error()})
		return
	}
	send(map[string]bool{"complete": complete})
}

func (s *service) verifyUpdate(w http.ResponseWriter, r *http.Request) {
	var q struct {
		Path   string `json:"path"`
		Size   int64  `json:"size"`
		Digest string `json:"sha512"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10)).Decode(&q) != nil || !filepath.IsAbs(q.Path) || q.Size <= 0 || !sha512Pattern.MatchString(q.Digest) {
		respond(w, 400, map[string]string{"code": "invalid_update_file"})
		return
	}
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	http.NewResponseController(w).SetWriteDeadline(time.Time{})
	file, stat, err := openUpdateFile(q.Path)
	if err != nil {
		code := "invalid_update_file"
		if os.IsNotExist(err) {
			code = "ENOENT"
		}
		respond(w, 422, map[string]string{"code": code, "message": err.Error()})
		return
	}
	defer file.Close()
	if stat.Size() != q.Size {
		respond(w, 422, map[string]string{"code": "size_mismatch", "message": "安装包已丢失或大小不匹配，请重新下载。"})
		return
	}
	hash := sha512.New()
	var n int64
	buf := make([]byte, 256<<10)
	for r.Context().Err() == nil {
		count, err := file.Read(buf)
		hash.Write(buf[:count])
		n += int64(count)
		if err == io.EOF {
			break
		}
		if err != nil || n > q.Size {
			respond(w, 422, map[string]string{"code": "read_failed", "message": "无法读取更新包。"})
			return
		}
	}
	if r.Context().Err() != nil {
		return
	}
	if n != q.Size || base64.StdEncoding.EncodeToString(hash.Sum(nil)) != q.Digest {
		respond(w, 422, map[string]string{"code": "digest_mismatch", "message": "安装包校验失败，请重新下载。"})
		return
	}
	respond(w, 200, true)
}
