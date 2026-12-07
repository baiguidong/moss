package main

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/x509"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf16"
)

const officialMarketURL = "https://baiguidong.github.io/moss-apps/v1/server-apps.json"
const officialMarketKey = "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAdQLwQoCsNT0ntYHPsfUF4hEbLM2YvQoDtA1M4Ib+RlM=\n-----END PUBLIC KEY-----"
const catalogSize = 512 << 10

var marketID = regexp.MustCompile("^[a-z0-9.-]{1,100}$")
var marketAdapter = regexp.MustCompile("^[a-z0-9/-]{1,80}$")
var toolName = regexp.MustCompile("^[a-zA-Z0-9_-]{1,64}$")
var credentialName = regexp.MustCompile("^[A-Z][A-Z0-9_]{0,47}$")
var artifactHash = regexp.MustCompile("^[a-f0-9]{64}$")

// Field order matches the release schema used by Node's persisted version hashes.
type marketArtifact struct {
	Runtime string `json:"runtime"`
	URL     string `json:"url"`
	SHA256  string `json:"sha256"`
	Size    int    `json:"size"`
}
type marketCredential struct {
	Key      string `json:"key"`
	Label    string `json:"label"`
	Required *bool  `json:"required,omitempty"`
}
type marketSkill struct {
	Name string `json:"name"`
	URI  string `json:"uri"`
}
type marketRelease struct {
	ID               string              `json:"id"`
	Version          string              `json:"version"`
	ExecutionTarget  string              `json:"executionTarget"`
	DisplayName      string              `json:"displayName"`
	Description      string              `json:"description"`
	Artifact         *marketArtifact     `json:"artifact,omitempty"`
	CredentialFields *[]marketCredential `json:"credentialFields,omitempty"`
	Adapter          string              `json:"adapter"`
	Tools            []string            `json:"tools"`
	Prompts          []string            `json:"prompts"`
	Skills           []marketSkill       `json:"skills"`
}

func jsLength(s string) int                { return len(utf16.Encode([]rune(s))) }
func lengthIn(s string, min, max int) bool { n := jsLength(s); return n >= min && n <= max }
func validURL(s string) bool {
	u, err := url.Parse(s)
	return err == nil && u.Scheme != "" && (u.Scheme != "https" && u.Scheme != "http" || u.Host != "")
}
func namedList(names []string, limit int, valid func(string) bool) bool {
	if names == nil || len(names) > limit {
		return false
	}
	seen := map[string]bool{}
	for _, n := range names {
		if !valid(n) || seen[n] {
			return false
		}
		seen[n] = true
	}
	return true
}
func canonicalJSON(v any) (string, error) {
	var b bytes.Buffer
	e := json.NewEncoder(&b)
	e.SetEscapeHTML(false)
	if err := e.Encode(v); err != nil {
		return "", err
	}
	value := strings.TrimSuffix(b.String(), "\n")
	// JSON.stringify emits actual Unicode line separators, while Go escapes them.
	if !strings.Contains(value, `\u202`) {
		return value, nil
	}
	var out strings.Builder
	for i := 0; i < len(value); {
		if value[i] == '\\' && i+1 < len(value) {
			if strings.HasPrefix(value[i:], `\u2028`) {
				out.WriteRune('\u2028')
				i += 6
				continue
			}
			if strings.HasPrefix(value[i:], `\u2029`) {
				out.WriteRune('\u2029')
				i += 6
				continue
			}
			out.WriteString(value[i : i+2])
			i += 2
			continue
		}
		out.WriteByte(value[i])
		i++
	}
	return out.String(), nil
}
func parseRelease(raw []byte, online bool) (marketRelease, error) {
	var m marketRelease
	invalid := errors.New("invalid release manifest")
	var f fields
	if json.Unmarshal(raw, &f) != nil || f == nil {
		return m, invalid
	}
	legacy := f["tools"] == nil
	common := strings.Fields("id version executionTarget displayName description artifact credentialFields adapter")
	keys := append(common, "tools", "prompts", "skills")
	if legacy {
		keys = append(common, "tool", "prompt", "skill")
	}
	for k, v := range f {
		if !slices.Contains(keys, k) || string(v) == "null" {
			return m, invalid
		}
	}
	// Zod strips additional fields from individual skills and rejects them on
	// credentials and artifacts. Check their strict shapes before decoding.
	if f["artifact"] != nil {
		var fields map[string]any
		if json.Unmarshal(f["artifact"], &fields) != nil || len(fields) != 4 {
			return m, invalid
		}
		for _, k := range []string{"runtime", "url", "sha256", "size"} {
			if fields[k] == nil {
				return m, invalid
			}
		}
	}
	if f["credentialFields"] != nil {
		var list []fields
		if json.Unmarshal(f["credentialFields"], &list) != nil || list == nil {
			return m, invalid
		}
		for _, field := range list {
			for k, v := range field {
				if (k != "key" && k != "label" && k != "required") || string(v) == "null" {
					return m, invalid
				}
			}
		}
	}
	if json.Unmarshal(raw, &m) != nil {
		return m, invalid
	}
	if legacy {
		var skill marketSkill
		if f["prompt"] == nil || f["tool"] == nil || json.Unmarshal(f["skill"], &skill) != nil {
			return m, invalid
		}
		prompt, ok := f.str("prompt")
		if !ok {
			return m, invalid
		}
		m.Tools = []string{stringField(f, "tool")}
		m.Prompts = []string{prompt}
		m.Skills = []marketSkill{skill}
	}
	if !marketID.MatchString(m.ID) || !lengthIn(m.Version, 1, 32) || m.ExecutionTarget != "server" || !lengthIn(m.DisplayName, 1, 100) || f["description"] == nil || !lengthIn(m.Description, 0, 300) || !marketAdapter.MatchString(m.Adapter) {
		return m, invalid
	}
	if a := m.Artifact; a != nil {
		if a.Runtime != "node" || !artifactHash.MatchString(a.SHA256) || a.Size < 1 || a.Size > 10<<20 || !validURL(a.URL) {
			return m, invalid
		}
		if !strings.HasPrefix(a.URL, "https://") && (online || !strings.HasPrefix(a.URL, "moss-upload:") || !artifactHash.MatchString(strings.TrimPrefix(a.URL, "moss-upload:"))) {
			return m, invalid
		}
	}
	if fs := m.CredentialFields; fs != nil {
		if len(*fs) > 6 {
			return m, invalid
		}
		required := false
		seen := map[string]bool{}
		for i := range *fs {
			field := &(*fs)[i]
			field.Label = strings.TrimSpace(field.Label)
			if !credentialName.MatchString(field.Key) || !lengthIn(field.Label, 1, 80) || seen[field.Key] {
				return m, invalid
			}
			seen[field.Key] = true
			if field.Required == nil || *field.Required {
				required = true
			}
		}
		if !required && m.Artifact == nil {
			return m, invalid
		}
	}
	if !namedList(m.Tools, 64, toolName.MatchString) || !namedList(m.Prompts, 64, func(s string) bool { return lengthIn(s, 1, 80) || legacy && s == "" }) || m.Skills == nil || len(m.Skills) > 32 {
		return m, invalid
	}
	seen := map[string]bool{}
	for _, skill := range m.Skills {
		if !lengthIn(skill.Name, 1, 100) || !lengthIn(skill.URI, 1, 256) || !validURL(skill.URI) || seen[skill.URI] {
			return m, invalid
		}
		seen[skill.URI] = true
	}
	return m, nil
}

type appCatalog struct {
	Apps       []marketRelease `json:"apps"`
	Offline    bool            `json:"offline"`
	VerifiedAt int64           `json:"verifiedAt"`
}

func verifiedCatalog(raw []byte, sig string, keys []byte) ([]marketRelease, error) {
	signature, _ := base64.StdEncoding.DecodeString(sig)
	verified := false
	for len(keys) > 0 {
		var b *pem.Block
		b, keys = pem.Decode(keys)
		if b == nil {
			break
		}
		key, err := x509.ParsePKIXPublicKey(b.Bytes)
		ed, ok := key.(ed25519.PublicKey)
		if err == nil && ok && ed25519.Verify(ed, raw, signature) {
			verified = true
			break
		}
	}
	if !verified {
		return nil, problem(502, "应用市场签名无效")
	}
	invalid := problem(502, "应用市场发行清单无效")
	var doc struct {
		SchemaVersion int
		Apps          []json.RawMessage
	}
	if json.Unmarshal(raw, &doc) != nil || doc.SchemaVersion != 1 && doc.SchemaVersion != 2 || doc.Apps == nil || len(doc.Apps) > 500 {
		return nil, invalid
	}
	result := []marketRelease{}
	seen := map[[2]string]bool{}
	for _, item := range doc.Apps {
		r, err := parseRelease(item, true)
		id := [2]string{r.ID, r.Version}
		if err != nil || seen[id] {
			return nil, invalid
		}
		seen[id] = true
		result = append(result, r)
	}
	return result, nil
}
func noRedirect(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }
func fetchCatalog(ctx context.Context, address string) ([]byte, string, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "GET", address, nil)
	if err != nil {
		return nil, "", err
	}
	client := http.Client{CheckRedirect: noRedirect}
	res, err := client.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer res.Body.Close()
	if res.StatusCode >= 500 || res.StatusCode/100 == 3 {
		return nil, "", errors.New("catalog offline")
	}
	if res.StatusCode/100 != 2 {
		return nil, "", problem(502, "应用市场拒绝请求")
	}
	signature := res.Header.Get("x-moss-signature")
	limit := int64(2*catalogSize + 256)
	if res.Header.Get("x-moss-signature") != "" {
		limit = catalogSize
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil {
		return nil, "", err
	}
	if int64(len(data)) > limit {
		return nil, "", problem(502, "应用市场索引过大")
	}
	if signature != "" {
		return data, signature, nil
	}
	var wire struct{ Catalog, Signature string }
	if json.Unmarshal(data, &wire) != nil || wire.Catalog == "" || len(wire.Catalog) > catalogSize || len(wire.Signature) != 88 {
		return nil, "", problem(502, "应用市场签名文件无效")
	}
	return []byte(wire.Catalog), wire.Signature, nil
}
func (s control) market(ctx context.Context, allowOffline bool) (appCatalog, error) {
	var catalog appCatalog
	addr := firstText(os.Getenv("MOSS_SERVER_APP_MARKET_URL"), officialMarketURL)
	source := tokenHash(addr)
	keys := []byte(officialMarketKey)
	path := os.Getenv("MOSS_SERVER_APP_MARKET_PUBLIC_KEY_FILE")
	if path != "" {
		var err error
		keys, err = os.ReadFile(path)
		if err != nil {
			return catalog, err
		}
	} else if addr != officialMarketURL {
		return catalog, problem(503, "请配置私有应用市场的验签公钥")
	}
	data, sig, err := fetchCatalog(ctx, addr)
	if err != nil {
		var api *apiError
		if errors.As(err, &api) {
			return catalog, err
		}
		if allowOffline {
			err = s.db.QueryRowContext(ctx, "SELECT catalog,signature,verified_at FROM server_app_market WHERE source=?", source).Scan(&data, &sig, &catalog.VerifiedAt)
			if err == nil {
				catalog.Offline = true
				catalog.Apps, err = verifiedCatalog(data, sig, keys)
				return catalog, err
			}
			if !errors.Is(err, sql.ErrNoRows) {
				return catalog, err
			}
		}
		return catalog, problem(503, "企业应用市场暂不可用")
	}
	catalog.Apps, err = verifiedCatalog(data, sig, keys)
	if err != nil {
		return catalog, err
	}
	catalog.VerifiedAt = time.Now().UnixMilli()
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return catalog, err
	}
	defer tx.Rollback()
	for _, release := range catalog.Apps {
		encoded, err := canonicalJSON(release)
		if err != nil {
			return catalog, err
		}
		hash := tokenHash(encoded)
		var pinned string
		err = tx.QueryRowContext(ctx, "SELECT digest FROM server_app_release_hashes WHERE source=? AND product=? AND version=?", source, release.ID, release.Version).Scan(&pinned)
		if errors.Is(err, sql.ErrNoRows) {
			_, err = tx.ExecContext(ctx, "INSERT INTO server_app_release_hashes(source,product,version,digest) VALUES (?,?,?,?)", source, release.ID, release.Version, hash)
		} else if err == nil && pinned != hash {
			return catalog, problem(502, "已发行的版本内容发生变化")
		}
		if err != nil {
			return catalog, err
		}
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM server_app_market WHERE source=?", source); err != nil {
		return catalog, err
	}
	if _, err = tx.ExecContext(ctx, "INSERT INTO server_app_market(source,catalog,signature,verified_at) VALUES (?,?,?,?)", source, string(data), sig, catalog.VerifiedAt); err != nil {
		return catalog, err
	}
	return catalog, tx.Commit()
}
