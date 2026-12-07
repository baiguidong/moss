package main

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode/utf16"

	"golang.org/x/text/collate"
	"golang.org/x/text/language"
)

const maxMemorySize = 512 << 10

var frontMatter = regexp.MustCompile("(?s)^---\\r?\\n(.*?)\\r?\\n---(?:\\r?\\n|$)")
var markdownHeading = regexp.MustCompile("(?m)^#\\s+(.+)$")
var metaField = regexp.MustCompile("^([A-Za-zA-Z][\\w-]*):\\s*(.*)$")
var markdownLink = regexp.MustCompile("\\[[^\\]]*\\]\\(([^)\\r\\n]+)\\)")
var linkTitle = regexp.MustCompile("\\s+[\\x22'].*$")
var leadingDotSlash = regexp.MustCompile("^\\./+")

func (s control) profileDir(userID string) string {
	return filepath.Join(s.c.Storage.DataDir, "profiles", "users", userID)
}
func profileRelative(path, label string) (string, error) {
	path = leadingDotSlash.ReplaceAllString(strings.ReplaceAll(strings.TrimSpace(path), "\\", "/"), "")
	if path == "" || len(utf16.Encode([]rune(path))) > 4096 || filepath.IsAbs(path) {
		return "", fmt.Errorf("Invalid %s.", label)
	}
	for _, part := range strings.Split(path, "/") {
		if part == "" || part == "." || part == ".." || len(utf16.Encode([]rune(part))) > 255 {
			return "", fmt.Errorf("Invalid %s.", label)
		}
	}
	return path, nil
}
func profileRoot(profile, child string) (string, error) {
	root, err := filepath.EvalSymlinks(profile)
	if err != nil {
		return "", err
	}
	dir := filepath.Join(root, child)
	info, err := os.Lstat(dir)
	if err != nil {
		return "", err
	}
	if !info.IsDir() {
		return "", fmt.Errorf("Profile %s root is not a safe directory.", child)
	}
	return dir, nil
}
func containedPath(dir, relative string) (string, error) {
	real, err := filepath.EvalSymlinks(filepath.Join(dir, relative))
	if err != nil {
		return "", err
	}
	sub, err := filepath.Rel(dir, real)
	if err != nil {
		return "", err
	}
	if !filepath.IsLocal(sub) || strings.HasPrefix(sub, "..") {
		return "", errors.New("Memory path is outside the profile.")
	}
	return real, nil
}
func millis(t time.Time) float64 { return float64(t.Unix())*1000 + float64(t.Nanosecond())/1e6 }
func readMarkdown(path string) (settingObject, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, errors.New("Memory entry is not a file.")
	}
	if info.Size() > maxMemorySize {
		return nil, errors.New("Memory entry is too large to read.")
	}
	data, err := io.ReadAll(io.LimitReader(f, maxMemorySize+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxMemorySize {
		return nil, errors.New("Memory entry is too large to read.")
	}
	return settingObject{"content": strings.ToValidUTF8(string(data), "�"), "bytes": len(data), "updatedAt": millis(info.ModTime()), "readable": true}, nil
}
func memoryMeta(raw, path string) settingObject {
	values := map[string]string{}
	if match := frontMatter.FindStringSubmatch(raw); match != nil {
		for _, line := range strings.Split(match[1], "\n") {
			if m := metaField.FindStringSubmatch(strings.TrimSuffix(line, "\r")); m != nil {
				v := strings.TrimSpace(m[2])
				if len(v) >= 2 && (v[0] == '"' || v[0] == 39) && v[0] == v[len(v)-1] {
					v = strings.TrimSpace(v[1 : len(v)-1])
				}
				values[strings.ToLower(m[1])] = v
			}
		}
		raw = raw[len(match[0]):]
	}
	isIndex := path == "MEMORY.md"
	title := values["name"]
	kind := firstText(values["type"], "memory")
	if title == "" {
		if h := markdownHeading.FindStringSubmatch(raw); h != nil {
			title = strings.TrimSpace(h[1])
		}
	}
	if title == "" {
		title = strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))
		if title == "" {
			title = path
		}
	}
	if isIndex {
		title = "记忆索引"
		kind = "index"
	}
	return settingObject{"id": path, "path": path, "isIndex": isIndex, "type": kind, "description": values["description"], "title": title}
}
func listMemory(root string) ([]settingObject, error) {
	list := []settingObject{}
	indexed := map[string]bool{"MEMORY.md": true}
	if path, err := containedPath(root, "MEMORY.md"); err == nil {
		if index, err := readMarkdown(path); err == nil {
			for _, link := range markdownLink.FindAllStringSubmatch(index["content"].(string), -1) {
				target := strings.TrimSpace(link[1])
				if strings.HasPrefix(target, "<") && strings.HasSuffix(target, ">") {
					target = target[1 : len(target)-1]
				} else {
					target = linkTitle.ReplaceAllString(target, "")
				}
				if file, err := profileRelative(target, "memory path"); err == nil {
					indexed[file] = true
				}
			}
		}
	}
	order := collate.New(language.AmericanEnglish)
	var walk func(string) error
	walk = func(prefix string) error {
		entries, err := os.ReadDir(filepath.Join(root, prefix))
		if err != nil {
			return nil
		}
		sort.SliceStable(entries, func(i, j int) bool {
			a, b := entries[i].Name(), entries[j].Name()
			if prefix == "" && (a == "MEMORY.md" || b == "MEMORY.md") {
				return a == "MEMORY.md"
			}
			return order.CompareString(a, b) < 0
		})
		for _, entry := range entries {
			if len(list) >= 500 {
				break
			}
			if strings.HasPrefix(entry.Name(), ".") || entry.Type()&os.ModeSymlink != 0 {
				continue
			}
			relative := filepath.Join(prefix, entry.Name())
			if entry.IsDir() {
				if err := walk(relative); err != nil {
					return err
				}
				continue
			}
			if !entry.Type().IsRegular() || !strings.HasSuffix(strings.ToLower(relative), ".md") {
				continue
			}
			real, err := containedPath(root, relative)
			if err != nil {
				continue
			}
			info, err := os.Stat(real)
			if err != nil {
				return err
			}
			readable := info.Size() <= maxMemorySize
			head := ""
			if readable {
				f, err := os.Open(real)
				if err != nil {
					return err
				}
				data, err := io.ReadAll(io.LimitReader(f, 64<<10))
				f.Close()
				if err != nil {
					return err
				}
				head = string(data)
			}
			result := memoryMeta(head, relative)
			result["indexed"] = indexed[relative]
			result["bytes"] = info.Size()
			result["updatedAt"] = millis(info.ModTime())
			result["readable"] = readable
			list = append(list, result)
		}
		return nil
	}
	err := walk("")
	return list, err
}
func sessionMemoryInfo(rec archivedSession) (settingObject, error) {
	result := settingObject{"sessionId": rec.ID, "exists": false, "bytes": 0, "updatedAt": nil, "readable": true}
	dir, err := filepath.EvalSymlinks(rec.TranscriptDir)
	if errors.Is(err, os.ErrNotExist) {
		return result, nil
	}
	if err != nil {
		return nil, err
	}
	file, err := containedPath(dir, filepath.Join(rec.TranscriptID, "session-memory", "summary.md"))
	if errors.Is(err, os.ErrNotExist) {
		return result, nil
	}
	if err != nil {
		return nil, err
	}
	st, err := os.Stat(file)
	if err != nil {
		return nil, err
	}
	if !st.Mode().IsRegular() {
		return nil, errors.New("Session memory entry is not a file.")
	}
	result["exists"] = true
	result["bytes"] = st.Size()
	result["updatedAt"] = millis(st.ModTime())
	result["readable"] = st.Size() <= maxMemorySize
	return result, nil
}
func (s control) profileMemory(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	if err := listScope(a); err != nil {
		return err
	}
	root, err := profileRoot(s.profileDir(a.Subject), "memory")
	if r.URL.Path == "/api/v1/profile/memory/read" {
		var result settingObject
		if err == nil {
			var relative, file string
			relative, err = profileRelative(r.URL.Query().Get("file"), "memory path")
			if err == nil {
				file, err = containedPath(root, relative)
			}
			if err == nil {
				result, err = readMarkdown(file)
			}
		}
		if errors.Is(err, os.ErrNotExist) {
			return problem(404, "Memory entry not found")
		}
		if err != nil {
			return problem(500, err.Error())
		}
		writeJSON(w, 200, result)
		return nil
	}
	files := []settingObject{}
	if err == nil {
		files, err = listMemory(root)
	}
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return problem(500, err.Error())
	}
	recs, err := s.archivedSessions(r.Context(), "s.org_id=? AND s.user_id=?", a.Organization, a.Subject)
	if err != nil {
		return err
	}
	items := []settingObject{}
	for _, rec := range recs {
		entry, err := sessionMemoryInfo(rec)
		if err != nil {
			return err
		}
		items = append(items, entry)
	}
	writeJSON(w, 200, settingObject{"global": settingObject{"rootLabel": "Moss Server / memory", "files": files}, "sessions": items})
	return nil
}
