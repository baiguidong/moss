package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"unicode/utf16"
)

// Settings live outside the database and are also read by the Node clients.
type settingObject = map[string]any

var settingsWrite sync.Mutex
var integerPrefix = regexp.MustCompile("^[+-]?[0-9]+")
var snapshotDefaults = settingObject{"maxSnapshotsPerEnvironment": float64(5), "maxBytesPerEnvironment": float64(20 << 30)}

func section(data settingObject, key string) settingObject {
	value, _ := data[key].(settingObject)
	return value
}
func copySection(data settingObject, key string) settingObject {
	result := settingObject{}
	maps.Copy(result, section(data, key))
	return result
}
func nonNull(values ...any) any {
	for _, value := range values {
		if value != nil {
			return value
		}
	}
	return nil
}
func settingString(values ...any) string {
	for _, value := range values {
		if text, ok := value.(string); ok {
			return strings.TrimSpace(text)
		}
	}
	return ""
}
func settingBool(values ...any) bool {
	for _, value := range values {
		if b, ok := value.(bool); ok {
			return b
		}
	}
	return false
}
func settingInt(low, high, fallback int, values ...any) int {
	for _, value := range values {
		prefix := integerPrefix.FindString(strings.TrimSpace(fmt.Sprint(value)))
		if number, err := strconv.ParseFloat(prefix, 64); err == nil && number >= float64(low) {
			return int(min(number, float64(high)))
		}
	}
	return fallback
}
func safePositive(value any) bool {
	n, ok := value.(float64)
	return ok && n > 0 && n <= 1<<53-1 && math.Trunc(n) == n
}
func modelNames(value any) []string {
	if names, ok := value.([]string); ok {
		return names
	}
	entries, _ := value.([]any)
	names := []string{}
	for _, entry := range entries {
		if name := settingString(entry); name != "" && !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	return names
}
func contextByModel(value any, names ...string) settingObject {
	result := settingObject{}
	input, _ := value.(settingObject)
	for name, limit := range input {
		name = strings.TrimSpace(name)
		if name == "" || len(utf16.Encode([]rune(name))) > 200 {
			continue
		}
		n := float64(200000)
		if limit != nil {
			var err error
			n, err = strconv.ParseFloat(strings.TrimSpace(fmt.Sprint(limit)), 64)
			if err != nil || !(n >= 1024 && n <= 10000000) || math.Trunc(n) != n {
				continue
			}
		}
		choice := 200000
		for _, size := range []int{500000, 800000, 1000000} {
			if n >= float64(size) {
				choice = size
			}
		}
		result[name] = choice
	}
	for _, name := range names {
		if name != "" && result[name] == nil {
			result[name] = 200000
		}
	}
	return result
}
func normalizeSettings(source, current settingObject) settingObject {
	models := section(source, "models")
	text := section(models, "text")
	thinking := section(text, "thinking")
	result := settingObject{}
	for field, nested := range map[string]string{"model": "model", "fastModel": "fastModel", "url": "baseUrl", "apiKey": "apiKey"} {
		result[field] = settingString(source[field], text[nested], current[field])
	}
	result["availableModels"] = modelNames(nonNull(source["availableModels"], text["availableModels"], current["availableModels"]))
	result["declaredContextByModel"] = contextByModel(nonNull(source["declaredContextByModel"], text["declaredContextByModel"], current["declaredContextByModel"]), result["model"].(string), result["fastModel"].(string))
	result["maxTurns"] = settingInt(1, 10000, 100, source["maxTurns"], text["maxTurns"], current["maxTurns"])
	result["thinkingBudgetTokens"] = settingInt(1024, 128000, 16000, source["thinkingBudgetTokens"], thinking["budgetTokens"], current["thinkingBudgetTokens"])
	result["thinkingMode"] = "adaptive"
	for _, mode := range []any{source["thinkingMode"], thinking["mode"], current["thinkingMode"]} {
		if mode == "enabled" || mode == "adaptive" || mode == "disabled" {
			result["thinkingMode"] = mode
			break
		}
	}
	result["bypassPermissions"] = settingBool(current["bypassPermissions"], os.Getenv("CLAUDE_CODE_BYPASS_PERMISSIONS") == "true")
	if v, ok := source["bypassPermissions"]; ok {
		result["bypassPermissions"] = v != nil && v != false && v != "" && v != float64(0)
	}
	image := section(source, "image")
	if image == nil {
		image = section(models, "image")
	}
	imageModel := settingString(image["model"], section(current, "image")["model"])
	if imageModel == "" {
		imageModel = "gpt-image-2"
	}
	result["image"] = settingObject{"model": imageModel}
	im, oldIM := section(source, "openIM"), section(current, "openIM")
	normalizedIM := settingObject{"enabled": settingBool(im["enabled"], oldIM["enabled"]), "requestTimeoutMs": settingInt(1000, 120000, 15000, im["requestTimeoutMs"], oldIM["requestTimeoutMs"])}
	for key, fallback := range map[string]string{"instanceId": "default", "apiUrl": "", "wsUrl": "", "chatUrl": "", "secret": "", "webhookSecret": "", "adminUserId": "imAdmin"} {
		v := settingString(im[key], oldIM[key])
		if strings.HasSuffix(key, "Url") {
			v = strings.TrimRight(v, "/")
		}
		if v == "" {
			v = fallback
		}
		normalizedIM[key] = v
	}
	result["openIM"] = normalizedIM
	const enforce = "enforceServerManagedSkillsExperts"
	result["resourceControl"] = settingObject{enforce: settingBool(section(source, "resourceControl")[enforce], section(current, "resourceControl")[enforce])}
	snap := copySection(section(current, "webui"), "snapshots")
	maps.Copy(snap, section(section(source, "webui"), "snapshots"))
	policy := maps.Clone(snapshotDefaults)
	for k := range policy {
		if safePositive(snap[k]) {
			policy[k] = snap[k]
		}
	}
	result["webui"] = settingObject{"snapshots": policy}
	return result
}

func loadSettings(path string) (settingObject, settingObject) {
	var raw settingObject
	data, err := os.ReadFile(path)
	exists := !errors.Is(err, os.ErrNotExist)
	if err == nil {
		var v any
		err = json.Unmarshal(data, &v)
		raw, _ = v.(settingObject)
	}
	if raw == nil {
		raw = settingObject{}
	}
	source := maps.Clone(raw)
	models := section(raw, "models")
	text := section(models, "text")
	for field, nested := range map[string]string{"model": "model", "fastModel": "fastModel", "availableModels": "availableModels", "url": "baseUrl", "apiKey": "apiKey", "maxTurns": "maxTurns"} {
		if v, ok := text[nested]; ok {
			source[field] = v
		}
	}
	for field, nested := range map[string]string{"thinkingMode": "mode", "thinkingBudgetTokens": "budgetTokens"} {
		if v, ok := section(text, "thinking")[nested]; ok {
			source[field] = v
		}
	}
	if image, ok := models["image"]; ok {
		source["image"] = image
	}
	state := normalizeSettings(source, nil)
	state["settingsPath"] = path
	state["settingsExists"] = exists
	state["settingsLoaded"] = err == nil
	state["settingsParseError"] = ""
	if exists && err != nil {
		state["settingsParseError"] = err.Error()
	}
	return raw, state
}
func validateSnapshots(patch settingObject) error {
	_, present := patch["webui"]
	if !present {
		return nil
	}
	webui := section(patch, "webui")
	if webui == nil {
		return problem(400, "webui must be an object")
	}
	if _, ok := webui["snapshots"]; !ok {
		return nil
	}
	snap := section(webui, "snapshots")
	if snap == nil {
		return problem(400, "快照额度必须为对象")
	}
	for key, v := range snap {
		if snapshotDefaults[key] == nil || !safePositive(v) {
			return problem(400, "无效的快照额度："+key+"，必须为正整数")
		}
	}
	return nil
}

func saveSettings(path string, raw, state settingObject) error {
	models := copySection(raw, "models")
	text := copySection(models, "text")
	thinking := copySection(text, "thinking")
	thinking["mode"] = state["thinkingMode"]
	thinking["budgetTokens"] = state["thinkingBudgetTokens"]
	text["thinking"] = thinking
	for field, nested := range map[string]string{"url": "baseUrl", "apiKey": "apiKey", "model": "model", "fastModel": "fastModel", "maxTurns": "maxTurns"} {
		text[nested] = state[field]
	}
	if len(state["availableModels"].([]string)) > 0 {
		text["availableModels"] = state["availableModels"]
	} else {
		delete(text, "availableModels")
	}
	if len(section(state, "declaredContextByModel")) > 0 {
		text["declaredContextByModel"] = state["declaredContextByModel"]
	}
	models["text"] = text
	models["image"] = state["image"]
	raw["models"] = models
	for _, k := range []string{"bypassPermissions", "openIM", "webui", "resourceControl"} {
		raw[k] = state[k]
	}
	for _, k := range strings.Fields("serverRuntime image model fastModel maxTurns thinkingMode thinkingBudgetTokens url apiKey serverUrl serverAuthToken skillStore") {
		delete(raw, k)
	}
	env := copySection(raw, "env")
	for _, k := range strings.Fields("MOSS_BASE_URL MOSS_AUTH_TOKEN MOSS_MODEL_BASE_URL MOSS_MODEL_AUTH_TOKEN MOSS_SERVER_URL MOSS_SERVER_AUTH_TOKEN") {
		delete(env, k)
	}
	if len(env) > 0 {
		raw["env"] = env
	} else {
		delete(raw, "env")
	}
	return writeAtomicJSON(path, raw)
}

func writeAtomicJSON(path string, value any) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, ".moss-json-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	enc := json.NewEncoder(f)
	enc.SetIndent("", "  ")
	enc.SetEscapeHTML(false)
	err = enc.Encode(value)
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), path)
}

func (s control) systemSettings(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	path := filepath.Join(s.c.home, "settings.json")
	if r.Method == "GET" {
		_, settings := loadSettings(path)
		if r.URL.Path == "/api/v1/webui/snapshot-policy" {
			writeJSON(w, 200, section(settings, "webui")["snapshots"])
		} else {
			writeJSON(w, 200, settings)
		}
		return nil
	}
	f, err := readObject(w, r)
	if err != nil {
		return err
	}
	patch, err := decodeFields(f)
	if err != nil {
		return err
	}
	if err := validateSnapshots(patch); err != nil {
		return err
	}
	settingsWrite.Lock()
	defer settingsWrite.Unlock()
	raw, current := loadSettings(path)
	next := normalizeSettings(patch, current)
	if err := saveSettings(path, raw, next); err != nil {
		return err
	}
	next["settingsPath"] = path
	next["settingsExists"] = true
	next["settingsLoaded"] = true
	next["settingsParseError"] = ""
	writeJSON(w, 200, next)
	return nil
}

func decodeFields(f fields) (settingObject, error) {
	patch := settingObject{}
	for key, raw := range f {
		var v any
		if err := json.Unmarshal(raw, &v); err != nil {
			return nil, err
		}
		patch[key] = v
	}
	return patch, nil
}
