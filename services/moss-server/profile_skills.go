package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
)

const profileArchiveLimit = 64 << 20
const profileExpandedLimit = 256 << 20
const skillManifestName = ".desktop-skills-sync.json"

type skillManifest struct {
	Version  int      `json:"version"`
	Revision string   `json:"revision"`
	Files    []string `json:"files"`
}

var skillLocks [64]sync.Mutex

func skillPath(value string) (string, error) {
	path, err := profileRelative(value, "skill archive path")
	if err != nil {
		return "", err
	}
	if !strings.Contains(path, "/") {
		return "", errors.New("Skill archive entries must include a skill directory.")
	}
	return path, nil
}
func loadSkillManifest(profile string) skillManifest {
	path := filepath.Join(profile, skillManifestName)
	if info, err := os.Lstat(path); err != nil || !info.Mode().IsRegular() {
		return skillManifest{}
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return skillManifest{}
	}
	var data struct {
		Revision string
		Files    []any
	}
	if json.Unmarshal(raw, &data) != nil {
		return skillManifest{}
	}
	m := skillManifest{Version: 1, Revision: data.Revision}
	seen := map[string]bool{}
	for _, v := range data.Files {
		if str, ok := v.(string); ok {
			if p, err := skillPath(str); err == nil && !seen[p] {
				seen[p] = true
				m.Files = append(m.Files, p)
			}
		}
	}
	return m
}
func unpackSkills(temp string, data []byte) ([]string, error) {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, errors.New("Corrupted zip: can't find end of central directory")
	}
	list := []string{}
	seen := map[string]bool{}
	var total int64
	for _, entry := range z.File {
		if entry.FileInfo().IsDir() {
			continue
		}
		if len(list) >= 10000 {
			return nil, errors.New("Skill archive has too many files.")
		}
		name, err := skillPath(entry.Name)
		if err != nil {
			return nil, err
		}
		if entry.UncompressedSize64 > uint64(profileExpandedLimit-total) {
			return nil, errors.New("Expanded skill archive is too large.")
		}
		dest := filepath.Join(temp, name)
		if err = os.MkdirAll(filepath.Dir(dest), 0700); err != nil {
			return nil, err
		}
		mode := os.FileMode(0600)
		if entry.CreatorVersion>>8 == 3 && entry.Mode().Perm() != 0 {
			mode = entry.Mode().Perm()
		}
		src, err := entry.Open()
		if err != nil {
			return nil, err
		}
		f, err := os.OpenFile(dest, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, mode)
		if err != nil {
			src.Close()
			return nil, err
		}
		n, err := io.Copy(f, io.LimitReader(src, profileExpandedLimit-total+1))
		src.Close()
		closeErr := f.Close()
		if err != nil {
			return nil, err
		}
		if closeErr != nil {
			return nil, closeErr
		}
		total += n
		if total > profileExpandedLimit {
			return nil, errors.New("Expanded skill archive is too large.")
		}
		if !seen[name] {
			list = append(list, name)
			seen[name] = true
		}
	}
	return list, nil
}
func skillDestination(root, name string, create bool) (string, error) {
	parent := root
	for _, part := range strings.Split(filepath.Dir(name), "/") {
		parent = filepath.Join(parent, part)
		info, err := os.Lstat(parent)
		if errors.Is(err, os.ErrNotExist) {
			if !create {
				return "", nil
			}
			if err = os.Mkdir(parent, 0700); err != nil {
				return "", err
			}
		} else if err != nil {
			return "", err
		} else if !info.IsDir() {
			return "", errors.New("Skill destination contains an unsafe path component.")
		}
	}
	return filepath.Join(parent, filepath.Base(name)), nil
}
func installSkills(profile string, data []byte, expected string) (result settingObject, err error) {
	sum := sha256.Sum256(data)
	revision := "sha256:" + hex.EncodeToString(sum[:])
	if expected != "" && expected != revision {
		return nil, errors.New("Skill archive checksum mismatch.")
	}
	if err = os.MkdirAll(profile, 0700); err != nil {
		return nil, err
	}
	if err = os.Mkdir(filepath.Join(profile, "skills"), 0700); err != nil && !errors.Is(err, os.ErrExist) {
		return nil, err
	}
	root, err := profileRoot(profile, "skills")
	if err != nil {
		return nil, err
	}
	previous := loadSkillManifest(profile)
	if previous.Revision == revision {
		return settingObject{"revision": revision, "unchanged": true, "fileCount": len(previous.Files)}, nil
	}
	staging, err := os.MkdirTemp(profile, ".skills-sync-*")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(staging)
	fresh := filepath.Join(staging, "new")
	list, err := unpackSkills(fresh, data)
	if err != nil {
		return nil, err
	}
	next := map[string]bool{}
	for _, name := range list {
		next[name] = true
	}
	backup := filepath.Join(staging, "previous")
	saved := map[string]string{}
	added := []string{}
	// Preserve unrelated user skills. Until the new manifest is committed, a failed
	// replace restores the previous files as well as the previous revision.
	defer func() {
		if err == nil {
			return
		}
		for _, target := range added {
			_ = os.Remove(target)
		}
		for target, old := range saved {
			_ = os.Rename(old, target)
		}
	}()
	toChange := slices.Clone(list)
	for _, old := range previous.Files {
		if !next[old] {
			toChange = append(toChange, old)
		}
	}
	for _, name := range toChange {
		target, e := skillDestination(root, name, next[name])
		if e != nil {
			return nil, e
		}
		if target == "" {
			continue
		}
		st, e := os.Lstat(target)
		if e == nil {
			if !st.Mode().IsRegular() && st.Mode()&os.ModeSymlink == 0 {
				return nil, errors.New("Skill destination is not a file.")
			}
			old := filepath.Join(backup, name)
			if e = os.MkdirAll(filepath.Dir(old), 0700); e != nil {
				return nil, e
			}
			if e = os.Rename(target, old); e != nil {
				return nil, e
			}
			saved[target] = old
		} else if !errors.Is(e, os.ErrNotExist) {
			return nil, e
		}
		if next[name] {
			if e = os.Rename(filepath.Join(fresh, name), target); e != nil {
				return nil, e
			}
			added = append(added, target)
		}
	}
	err = writeAtomicJSON(filepath.Join(profile, skillManifestName), skillManifest{1, revision, list})
	if err != nil {
		return nil, err
	}
	for _, name := range previous.Files {
		if next[name] {
			continue
		}
		for dir := filepath.Dir(filepath.Join(root, name)); dir != root; dir = filepath.Dir(dir) {
			if os.Remove(dir) != nil {
				break
			}
		}
	}
	return settingObject{"revision": revision, "fileCount": len(list), "unchanged": false}, nil
}
func (s control) profileSkills(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	profile := s.profileDir(a.Subject)
	if r.Method == "GET" {
		m := loadSkillManifest(profile)
		writeJSON(w, 200, settingObject{"revision": m.Revision, "fileCount": len(m.Files)})
		return nil
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, profileArchiveLimit))
	if err != nil {
		var large *http.MaxBytesError
		if errors.As(err, &large) {
			return problem(413, "Request body too large")
		}
		return err
	}
	sum := sha256.Sum256([]byte(profile))
	lock := &skillLocks[sum[0]%64]
	lock.Lock()
	defer lock.Unlock()
	result, err := installSkills(profile, data, strings.TrimSpace(r.Header.Get("x-moss-content-sha256")))
	if err != nil {
		return problem(400, err.Error())
	}
	writeJSON(w, 200, result)
	return nil
}
