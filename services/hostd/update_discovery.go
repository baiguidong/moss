package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"golang.org/x/mod/semver"
	"gopkg.in/yaml.v3"
)

const updateRepo = "baiguidong/moss"
const updateAPI = "https://api.github.com/repos/" + updateRepo + "/releases"

type updateQuery struct {
	Current  string `json:"currentVersion"`
	Platform string `json:"platform"`
	Arch     string `json:"arch"`
	Package  string `json:"packageType"`
	Tag      string `json:"tag,omitempty"`
	Name     string `json:"name,omitempty"`
	Size     int64  `json:"size,omitempty"`
}
type releaseFile struct {
	Name string `json:"name"`
	Size int64  `json:"size"`
	URL  string `json:"browser_download_url"`
}
type githubRelease struct {
	Tag    string        `json:"tag_name"`
	Draft  bool          `json:"draft"`
	Pre    bool          `json:"prerelease"`
	Body   string        `json:"body"`
	Assets []releaseFile `json:"assets"`
}

// Field order is part of the persisted JS candidate digest.
type updateAsset struct {
	Name  string `json:"name"`
	Size  int64  `json:"size"`
	URL   string `json:"url"`
	SHA   string `json:"sha512"`
	Stage int    `json:"windowsStage,omitempty"`
}
type readRelease func(address string, api bool) ([]byte, int, error)

func fullVersion(raw string) string {
	v := "v" + strings.TrimPrefix(strings.TrimSpace(raw), "v")
	core := strings.FieldsFunc(v[1:], func(r rune) bool { return r == '-' || r == '+' })
	if len(v) > 257 || !semver.IsValid(v) || len(core) == 0 {
		return ""
	}
	parts := strings.Split(core[0], ".")
	if len(parts) != 3 {
		return ""
	}
	for _, p := range parts {
		n, err := strconv.ParseUint(p, 10, 64)
		if err != nil || n > 1<<53-1 {
			return ""
		}
	}
	return v
}

func (q updateQuery) filename(version string) string {
	if q.Arch != "arm64" && q.Arch != "x64" {
		return ""
	}
	if q.Platform == "darwin" {
		if q.Package == "zip" {
			return "Moss-" + version + "-" + q.Arch + "-mac.zip"
		}
		return "Moss-" + version + "-" + q.Arch + ".dmg"
	}
	if q.Platform == "win32" {
		prefix := "Moss-Setup-"
		if q.Package == "portable" {
			prefix = "Moss-Portable-"
		}
		return prefix + version + "-" + q.Arch + ".exe"
	}
	return ""
}
func uniqueFile(files []releaseFile, name string) *releaseFile {
	var found *releaseFile
	for i := range files {
		if files[i].Name == name {
			if found != nil {
				return nil
			}
			found = &files[i]
		}
	}
	return found
}
func boundFile(file *releaseFile, feed string) error {
	if file.URL != feed+url.QueryEscape(file.Name) {
		return errors.New("更新资产不属于当前版本。")
	}
	if file.Size <= 0 || file.Size > 1<<53-1 {
		return errors.New("更新资产大小无效。")
	}
	return nil
}

func discoverUpdate(q updateQuery, read readRelease) (any, error) {
	current := fullVersion(q.Current)
	if current == "" {
		return nil, errors.New("当前版本号无效，无法检查更新。")
	}
	var latest *githubRelease
	type note struct{ version, text string }
	var notes []note
	for page := 1; ; page++ {
		data, _, err := read(fmt.Sprintf("%s?per_page=30&page=%d", updateAPI, page), true)
		if err != nil {
			return nil, err
		}
		var batch []githubRelease
		if json.Unmarshal(data, &batch) != nil || batch == nil {
			return nil, errors.New("更新服务器返回格式错误。")
		}
		for i := range batch {
			rel := &batch[i]
			v := fullVersion(strings.TrimPrefix(rel.Tag, "v"))
			if rel.Draft || rel.Pre || v == "" || semver.Prerelease(v) != "" {
				continue
			}
			if latest == nil || semver.Compare(v, fullVersion(strings.TrimPrefix(latest.Tag, "v"))) > 0 {
				latest = rel
			}
			if semver.Compare(v, current) > 0 {
				body := strings.TrimSpace(rel.Body)
				if body == "" {
					body = "该版本未提供更新说明。"
				}
				notes = append(notes, note{v, rel.Tag + "\n" + body})
			}
		}
		if len(batch) < 30 {
			break
		}
	}
	if latest == nil {
		return nil, errors.New("尚未找到已发布的稳定版本。")
	}
	if len(notes) == 0 {
		return nil, nil
	}
	version := strings.TrimPrefix(latest.Tag, "v")
	base := "https://github.com/" + updateRepo + "/releases/"
	feed := base + "download/" + url.QueryEscape(latest.Tag) + "/"
	html := base + "tag/" + url.QueryEscape(latest.Tag)
	file := uniqueFile(latest.Assets, q.filename(version))
	if file == nil {
		return map[string]any{"unsupported": true, "version": version, "htmlUrl": html, "reason": fmt.Sprintf("此版本尚无适用于 %s %s（%s）的安装包。", q.Platform, q.Arch, q.Package)}, nil
	}
	if err := boundFile(file, feed); err != nil {
		return nil, err
	}
	manifest := "latest.yml"
	if q.Package == "portable" {
		manifest = "SHA512SUMS"
	} else if q.Platform == "darwin" {
		manifest = "latest-mac.yml"
	}
	meta := uniqueFile(latest.Assets, manifest)
	if meta == nil {
		return nil, fmt.Errorf("发布版本缺少 %s，请前往发布页。", manifest)
	}
	if err := boundFile(meta, feed); err != nil {
		return nil, err
	}
	data, _, err := read(meta.URL, false)
	if err != nil {
		return nil, err
	}
	asset := updateAsset{Name: file.Name, Size: file.Size, URL: file.URL}
	if err := asset.verifyManifest(data, version, q.Package == "portable"); err != nil {
		return nil, err
	}
	identity := struct {
		Tag      string      `json:"tag"`
		Version  string      `json:"version"`
		Asset    updateAsset `json:"asset"`
		Platform string      `json:"platform"`
		Arch     string      `json:"arch"`
	}{latest.Tag, version, asset, q.Platform, q.Arch}
	encoded, err := json.Marshal(identity)
	if err != nil {
		return nil, err
	}
	sort.SliceStable(notes, func(i, j int) bool { return semver.Compare(notes[i].version, notes[j].version) > 0 })
	texts := make([]string, len(notes))
	for i, n := range notes {
		texts[i] = n.text
	}
	return map[string]any{"tag": latest.Tag, "version": version, "asset": asset, "id": fmt.Sprintf("%x", sha256.Sum256(encoded)), "feedUrl": feed, "htmlUrl": html, "notes": strings.Join(texts, "\n\n")}, nil
}

var checksumLine = regexp.MustCompile("(?i)^([a-f0-9]{128}) [ *](.+)$")
var sha512Pattern = regexp.MustCompile("^[A-Za-z0-9+/]{86}==$")

func (a *updateAsset) verifyManifest(data []byte, version string, portable bool) error {
	if portable {
		count := 0
		for _, line := range strings.Split(string(data), "\n") {
			m := checksumLine.FindStringSubmatch(strings.TrimSuffix(line, "\r"))
			if m != nil && m[2] == a.Name {
				sum, _ := hex.DecodeString(m[1])
				a.SHA = base64.StdEncoding.EncodeToString(sum)
				count++
			}
		}
		if count != 1 {
			return errors.New("便携版缺少匹配的 SHA-512 校验信息。")
		}
		return nil
	}
	var meta map[string]any
	decoder := yaml.NewDecoder(bytes.NewReader(data))
	if err := decoder.Decode(&meta); err != nil {
		return err
	}
	if decoder.Decode(new(any)) != io.EOF {
		return errors.New("更新元数据应包含一个 YAML 文档。")
	}
	files, ok := meta["files"].([]any)
	if !ok || meta["version"] != version {
		return errors.New("更新元数据版本不匹配。")
	}
	var hits int
	for _, entry := range files {
		f, _ := entry.(map[string]any)
		if f["url"] != a.Name && f["url"] != url.QueryEscape(a.Name) {
			continue
		}
		hits++
		if !sameNumber(f["size"], a.Size) {
			return errors.New("更新元数据中的文件名或大小不匹配。")
		}
		a.SHA, _ = f["sha512"].(string)
	}
	if hits != 1 {
		return errors.New("更新元数据中的文件名或大小不匹配。")
	}
	if !sha512Pattern.MatchString(a.SHA) {
		return errors.New("更新包缺少有效的 SHA-512 校验信息。")
	}
	if sameNumber(meta["mossWindowsStage"], 1) {
		a.Stage = 1
	}
	return nil
}
func sameNumber(value any, n int64) bool {
	switch v := value.(type) {
	case int:
		return int64(v) == n
	case float64:
		return v == float64(n)
	case uint64:
		return v == uint64(n)
	}
	return false
}

func updateWithdrawn(q updateQuery, read readRelease) bool {
	data, status, err := read(updateAPI+"/tags/"+url.QueryEscape(q.Tag), true)
	if err != nil {
		return status == 404
	}
	var rel struct {
		Draft, Prerelease bool
		Assets            json.RawMessage
	}
	if json.Unmarshal(data, &rel) != nil {
		return false
	}
	if rel.Draft || rel.Prerelease {
		return true
	}
	var files []map[string]any
	if json.Unmarshal(rel.Assets, &files) != nil || files == nil {
		return false
	}
	for _, f := range files {
		if f == nil {
			return false
		}
		if f["name"] == q.Name && sameNumber(f["size"], q.Size) {
			return false
		}
	}
	return true
}
