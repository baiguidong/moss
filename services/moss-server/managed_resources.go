package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

type managedStore struct {
	Resources []settingObject     `json:"resources"`
	Grants    map[string][]string `json:"grants"`
	Policies  map[string]struct {
		Mode        string
		ResourceIDs []string
	} `json:"policies,omitempty"`
}

var resourceLock sync.Mutex
var resourceID = regexp.MustCompile("^[A-Za-z0-9][A-Za-z0-9._:-]*$")
var unsafeFileChar = regexp.MustCompile("[^A-Za-z0-9._-]+")

func grantKey(org, id, kind string) string {
	key, _ := canonicalJSON([]string{org, id, kind})
	return key
}
func loadResources(dir string) (managedStore, error) {
	result := managedStore{Resources: []settingObject{}}
	raw, err := os.ReadFile(filepath.Join(dir, "index.json"))
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return result, err
	}
	if err == nil {
		if err = json.Unmarshal(raw, &result); err != nil {
			return result, err
		}
	}
	result.Resources = slices.DeleteFunc(result.Resources, func(item settingObject) bool { return item["kind"] != "expert" && item["kind"] != "skill" })
	for _, item := range result.Resources {
		item["category"] = categoryName(asText(item["kind"]), item["category"], nil)
		item["dependencies"] = resourceStrings(item["dependencies"])
	}
	if result.Grants == nil {
		result.Grants = map[string][]string{}
		for key, policy := range result.Policies {
			var parts []string
			if err := json.Unmarshal([]byte(key), &parts); err != nil || len(parts) != 3 {
				return result, errors.New("invalid saved resource policy")
			}
			ids := []string{}
			for _, resource := range result.list(parts[0], parts[2]) {
				in := slices.Contains(policy.ResourceIDs, asText(resource["id"])) || slices.Contains(policy.ResourceIDs, asText(resource["slug"]))
				if policy.Mode == "inherit" || policy.Mode == "deny_list" && !in || policy.Mode == "allow_list" && in {
					ids = append(ids, asText(resource["id"]))
				}
			}
			result.Grants[key] = ids
		}
	}
	result.Policies = nil
	return result, nil
}
func resourceStrings(v any) []string {
	if s, ok := v.([]string); ok {
		return s
	}
	out := []string{}
	arr, _ := v.([]any)
	for _, x := range arr {
		if str, ok := x.(string); ok {
			out = append(out, str)
		}
	}
	return out
}
func (m managedStore) list(org, kind string) []settingObject {
	items := []settingObject{}
	for _, v := range m.Resources {
		if v["orgId"] == org && (kind == "" || v["kind"] == kind) {
			items = append(items, v)
		}
	}
	return items
}
func (m managedStore) find(org, kind, id string, slug bool) settingObject {
	for _, v := range m.Resources {
		if v["orgId"] == org && v["kind"] == kind && (v["id"] == id || slug && v["slug"] == id) {
			return v
		}
	}
	return nil
}
func (m managedStore) assigned(org, user, kind string) []string {
	if ids, ok := m.Grants[grantKey(org, user, kind)]; ok {
		return slices.Clone(ids)
	}
	ids := []string{}
	if kind == "expert" {
		for _, v := range m.list(org, kind) {
			ids = append(ids, asText(v["id"]))
		}
	}
	return ids
}
func (m managedStore) allowed(v settingObject, user string) bool {
	return v != nil && v["enabled"] == true && slices.Contains(m.assigned(asText(v["orgId"]), user, asText(v["kind"])), asText(v["id"]))
}
func (m managedStore) visible(v settingObject, user string) bool {
	if !m.allowed(v, user) {
		return false
	}
	if v["kind"] == "expert" {
		for _, dep := range resourceStrings(v["dependencies"]) {
			if !m.allowed(m.find(asText(v["orgId"]), "skill", dep, true), user) {
				return false
			}
		}
	}
	return true
}
func (m managedStore) persist(dir string) error {
	return writeAtomicJSON(filepath.Join(dir, "index.json"), m)
}
func resourcePackagePath(dir string, v settingObject) string {
	file := asText(v["packageFile"])
	if file == "" || file == "." || file == ".." || filepath.Base(file) != file {
		return ""
	}
	return filepath.Join(dir, "packages", file)
}
func (m managedStore) discard(dir string, v settingObject) {
	path := resourcePackagePath(dir, v)
	if path == "" {
		return
	}
	for _, item := range m.Resources {
		if item["packageFile"] == v["packageFile"] {
			return
		}
	}
	_ = os.Remove(path)
	_ = os.Remove(path + ".thumbnail")
}
func packageEntries(data []byte, kind string) (map[string]*zip.File, error) {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, err
	}
	entry := "SKILL.md"
	if kind == "expert" {
		entry = "assistant.md"
	}
	var files []*zip.File
	prefix := ""
	found := false
	for _, f := range z.File {
		name := strings.TrimPrefix(f.Name, "./")
		if f.FileInfo().IsDir() || strings.HasPrefix(name, "__MACOSX/") || strings.HasSuffix(name, ".DS_Store") {
			continue
		}
		files = append(files, f)
		if name == entry {
			found = true
			prefix = ""
		} else if !found && strings.Count(name, "/") == 1 && strings.HasSuffix(name, "/"+entry) {
			prefix = strings.TrimSuffix(name, entry)
			found = true
		}
	}
	if !found {
		return nil, errors.New("ZIP 缺少 " + entry)
	}
	out := map[string]*zip.File{}
	for _, f := range files {
		name := strings.TrimPrefix(f.Name, "./")
		rel := strings.TrimPrefix(name, prefix)
		if !strings.HasPrefix(name, prefix) || filepath.Clean(rel) != rel || !filepath.IsLocal(rel) || strings.ContainsAny(rel, ":\\") || rel == "." {
			return nil, errors.New("ZIP 文件路径无效")
		}
		out[rel] = f
	}
	return out, nil
}
func zipContents(file *zip.File, limit int64) ([]byte, error) {
	if file.UncompressedSize64 > uint64(limit) {
		return nil, errors.New("ZIP entry is too large")
	}
	f, err := file.Open()
	if err != nil {
		return nil, err
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, limit+1))
	if int64(len(b)) > limit {
		return nil, errors.New("ZIP entry is too large")
	}
	return b, err
}
func resourceText(limit int, fallback string, vs ...any) string {
	for _, v := range vs {
		str, ok := v.(string)
		if ok && strings.TrimSpace(str) != "" {
			return truncateText(strings.TrimSpace(str), limit)
		}
	}
	return fallback
}
func (m *managedStore) install(dir, org, kind string, f settingObject, data []byte) (settingObject, error) {
	slug := resourceText(128, "", f["slug"])
	if !resourceID.MatchString(org) || !resourceID.MatchString(slug) || strings.Contains(slug, ":") {
		return nil, problem(400, "无效的资源标识")
	}
	if len(data) == 0 {
		return nil, problem(400, "缺少资源 ZIP")
	}
	files, err := packageEntries(data, kind)
	meta := settingObject{}
	if err == nil && files["_moss_meta.json"] != nil {
		var raw []byte
		raw, err = zipContents(files["_moss_meta.json"], 256<<20)
		if err == nil && (json.Unmarshal(raw, &meta) != nil || meta == nil) {
			err = errors.New("无效的资源元数据")
		}
	}
	if err != nil {
		return nil, problem(400, "资源 ZIP 无效："+err.Error())
	}
	now := time.Now().UnixMilli()
	var old settingObject
	for _, item := range m.list(org, kind) {
		if item["slug"] == slug {
			old = item
			break
		}
	}
	id := kind + "-" + uuid.NewString()
	if old != nil {
		id = asText(old["id"])
	}
	sum := sha256.Sum256(data)
	digest := hex.EncodeToString(sum[:])
	name := resourceText(512, slug, f["name"])
	item := settingObject{"id": id, "orgId": org, "kind": kind, "slug": slug, "name": name, "displayName": resourceText(512, name, f["display_name"], meta["display_name"]), "description": resourceText(512, "", f["description"], meta["description"]), "icon": resourceText(512, "", f["icon"], meta["icon"], meta["avatar"], meta["emoji"]), "version": resourceText(128, "1.0.0", f["version"], meta["installed_version"], meta["version"]), "sha256": digest, "enabled": true, "createdAt": now, "updatedAt": now}
	item["category"] = resourceText(512, "", categoryName(kind, firstText(f["category"], meta["category_name"], meta["categoryName"], meta["category"], meta["category_id"], meta["categoryId"]), nil))
	deps := []string{}
	for _, dep := range resourceStrings(nonNull(f["dependencies"], meta["dependencies"])) {
		v := resourceText(128, "", dep)
		if resourceID.MatchString(v) {
			deps = append(deps, v)
		}
	}
	item["dependencies"] = deps
	item["metadata"] = settingObject{}
	if old != nil {
		item["metadata"] = old["metadata"]
		item["createdAt"] = old["createdAt"]
		item["enabled"] = old["enabled"]
	}
	if metadata := section(f, "metadata"); metadata != nil {
		item["metadata"] = metadata
	}
	item["packageFile"] = fmt.Sprintf("%s-%s-%s.pkg", unsafeFileChar.ReplaceAllString(org, "_"), unsafeFileChar.ReplaceAllString(id, "_"), digest)
	path := resourcePackagePath(dir, item)
	if err = os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return nil, err
	}
	if _, err = os.Stat(path); errors.Is(err, os.ErrNotExist) {
		temp := path + ".tmp-" + uuid.NewString()
		defer os.Remove(temp)
		if err = os.WriteFile(temp, data, 0600); err != nil {
			return nil, err
		}
		if err = os.Rename(temp, path); err != nil {
			return nil, err
		}
	} else if err != nil {
		return nil, err
	}
	if old != nil {
		for i, v := range m.Resources {
			if v["orgId"] == org && v["id"] == id {
				m.Resources[i] = item
				break
			}
		}
	} else {
		m.Resources = append(m.Resources, item)
		if kind == "expert" {
			for key, ids := range m.Grants {
				var p []string
				if json.Unmarshal([]byte(key), &p) == nil && len(p) == 3 && p[0] == org && p[2] == kind {
					m.Grants[key] = append(ids, id)
				}
			}
		}
	}
	if err = m.persist(dir); err != nil {
		if disk, readErr := loadResources(dir); readErr == nil {
			disk.discard(dir, item)
		}
		return nil, err
	}
	m.discard(dir, old)
	resourceIcon(dir, item, files)
	return item, nil
}
func (m managedStore) display(dir string, items []settingObject) []settingObject {
	out := make([]settingObject, 0, len(items))
	for _, item := range items {
		v := maps.Clone(item)
		v["icon"] = resourceIcon(dir, item, nil)
		out = append(out, v)
	}
	return out
}
func decodePackage(raw string) ([]byte, error) {
	v := strings.Map(func(r rune) rune {
		if r == '-' {
			return '+'
		}
		if r == '_' {
			return '/'
		}
		if r == '\n' || r == '\r' || r == ' ' {
			return -1
		}
		return r
	}, raw)
	return base64.RawStdEncoding.DecodeString(strings.TrimRight(v, "="))
}
