package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
)

func providerCatalog(ctx context.Context, address, key string) (settingObject, error) {
	address = strings.TrimSpace(address)
	if address == "" {
		return nil, errors.New("请先填写 API URL。")
	}
	u, err := url.Parse(address)
	if err != nil || u.Scheme == "" {
		return nil, errors.New("API URL 无效。")
	}
	if u.Scheme != "https" && u.Scheme != "http" {
		return nil, errors.New("API URL 必须使用 http 或 https。")
	}
	if u.Hostname() == "" {
		return nil, errors.New("API URL 无效。")
	}
	path := strings.TrimRight(u.EscapedPath(), "/")
	if !strings.HasSuffix(strings.ToLower(path), "/v1") {
		path += "/v1"
	}
	u.RawPath = path + "/models"
	u.Path, _ = url.PathUnescape(u.RawPath)
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "GET", u.String(), nil)
	if err != nil {
		return nil, errors.New("API URL 无效。")
	}
	req.Header.Set("Accept", "application/json")
	if k := strings.TrimSpace(key); k != "" {
		req.Header.Set("Authorization", "Bearer "+k)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return nil, errors.New("获取模型列表超时，请检查 API URL。")
		}
		return nil, errors.New("fetch failed")
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		return nil, err
	}
	var payload any
	_ = json.Unmarshal(raw, &payload)
	object, _ := payload.(settingObject)
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		msg := firstText(section(object, "error")["message"], object["message"], string(raw), http.StatusText(res.StatusCode))
		chars := []rune(msg)
		return nil, fmt.Errorf("获取模型列表失败（HTTP %d）：%s", res.StatusCode, string(chars[:min(len(chars), 500)]))
	}
	entries, ok := object["data"].([]any)
	if !ok {
		entries, _ = payload.([]any)
	}
	models := []string{}
	windows := settingObject{}
	for _, item := range entries {
		entry, _ := item.(settingObject)
		id := settingString(item)
		if entry != nil {
			id = settingString(firstText(entry["id"], entry["name"]))
		}
		if id == "" {
			continue
		}
		if !slices.Contains(models, id) {
			models = append(models, id)
		}
		size := nonNull(entry["context_window"], entry["max_input_tokens"])
		if safePositive(size) {
			windows[id] = size
		}
	}
	if len(models) == 0 {
		return nil, errors.New("接口未返回可用模型。")
	}
	return settingObject{"models": models, "contextWindows": windows}, nil
}

func (s control) modelCatalog(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	f, err := readObject(w, r)
	if err != nil {
		return err
	}
	var result settingObject
	if s.c.NewAPI.enabled() {
		key := s.c.NewAPI.CatalogAPIKey
		if key == "" {
			account, err := s.newAPI.account(r.Context(), s.db, a)
			if err != nil {
				return problem(502, err.Error())
			}
			key = account["apiKey"]
		}
		models, e := s.newAPI.catalog(r.Context(), key, s.c.NewAPI.CatalogAPIKey != "")
		err = e
		result = settingObject{"models": models}
	} else {
		result, err = providerCatalog(r.Context(), stringField(f, "url"), stringField(f, "apiKey"))
	}
	if err != nil {
		return problem(502, err.Error())
	}
	writeJSON(w, 200, result)
	return nil
}
