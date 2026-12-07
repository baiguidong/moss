package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"golang.org/x/text/collate"
	"golang.org/x/text/language"
	"io"
	"net/http"
	"net/url"
	"os"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
)

type hubCategory struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

func hubText(value any) string {
	if v, ok := value.(bool); ok {
		return strconv.FormatBool(v)
	}
	if obj, ok := value.(map[string]any); ok {
		return hubLabel(obj, "zh", "zh-CN", "zhCN", "displayName", "display_name", "name", "title", "en", "en-US")
	}
	return strings.TrimSpace(asText(value))
}
func hubLabel(v settingObject, keys ...string) string {
	for _, key := range keys {
		if text := hubText(v[key]); text != "" {
			return text
		}
	}
	return ""
}
func categoryID(value any) string {
	if s := hubLabel(obj(value), "key", "id", "categoryId", "slug"); s != "" {
		return s
	}
	return hubText(value)
}
func categoryName(kind string, value any, categories []hubCategory) string {
	id := categoryID(value)
	for _, c := range categories {
		if c.ID == id {
			return c.Name
		}
	}
	return firstText(hubLabel(obj(value), "displayName", "nameZh", "name", "title"), defaultCategories[kind][id], id)
}
func hubBase(kind string) string {
	def := "https://api.skillhub.cn"
	v := firstText(os.Getenv("MOSS_SKILL_HUB_BASE_URL"), os.Getenv("MOSS_HUB_API_BASE_URL"))
	if kind == "expert" {
		def = "https://acc-1258344699.cos.accelerate.myqcloud.com/workbuddy/expert-marketplace"
		v = os.Getenv("MOSS_EXPERT_HUB_BASE_URL")
	}
	u, err := url.Parse(strings.TrimSpace(v))
	if err != nil || u.Host == "" || u.Scheme != "http" && u.Scheme != "https" {
		return def
	}
	return u.Scheme + "://" + u.Host + strings.TrimRight(u.EscapedPath(), "/")
}
func hubFetch(ctx context.Context, kind, path string, query url.Values, isJSON bool) ([]byte, error) {
	target := hubBase(kind) + "/" + path
	if len(query) > 0 {
		target += "?" + query.Encode()
	}
	timeout := 120 * time.Second
	accept := "*/*"
	if isJSON {
		timeout = 30 * time.Second
		accept = "application/json"
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "GET", target, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", accept)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return nil, fmt.Errorf("hub request failed (%d)", res.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, 256<<20+1))
	if len(data) > 256<<20 {
		return nil, errors.New("hub response too large")
	}
	return data, err
}
func hubJSON(ctx context.Context, kind, path string, query url.Values) (settingObject, error) {
	raw, err := hubFetch(ctx, kind, path, query, true)
	if err != nil {
		return nil, err
	}
	var result settingObject
	err = json.Unmarshal(raw, &result)
	return result, err
}
func hubArray(obj settingObject, keys ...string) []any {
	for _, key := range keys {
		if v, ok := obj[key].([]any); ok {
			return v
		}
	}
	return []any{}
}
func hubCategories(kind string, items []any) []hubCategory {
	seen := map[string]bool{}
	result := []hubCategory{}
	for _, v := range items {
		id := categoryID(v)
		if id != "" && !seen[id] && obj(v)["active"] != false {
			seen[id] = true
			result = append(result, hubCategory{id, categoryName(kind, v, nil)})
		}
	}
	return result
}
func skillCategories(ctx context.Context) []hubCategory {
	data, err := hubJSON(ctx, "skill", "api/v1/categories", nil)
	if err == nil {
		return hubCategories("skill", hubArray(data, "items", "data"))
	}
	// The embedded JSON retains the public hub's category order.
	raw, _ := schemas.ReadFile("schema/hub-category-names.json")
	var sections map[string]json.RawMessage
	_ = json.Unmarshal(raw, &sections)
	dec := json.NewDecoder(strings.NewReader(string(sections["skill"])))
	_, _ = dec.Token()
	result := []hubCategory{}
	for dec.More() {
		key, _ := dec.Token()
		var name string
		_ = dec.Decode(&name)
		result = append(result, hubCategory{key.(string), name})
	}
	return result
}

type expertManifest struct {
	Categories []any           `json:"categories"`
	Experts    []settingObject `json:"experts"`
}

func getExperts(ctx context.Context) (expertManifest, error) {
	result := expertManifest{[]any{}, []settingObject{}}
	seen := map[string]bool{}
	for i, name := range []string{"expert_center.json", "externalExpert.json"} {
		data, err := hubJSON(ctx, "expert", name, nil)
		if err != nil {
			if i == 0 {
				return result, errors.New("Expert Hub manifest unavailable")
			}
			continue
		}
		result.Categories = append(result.Categories, hubArray(data, "categories", "categoryList", "expertCategories")...)
		for _, v := range hubArray(data, "experts", "expertList", "items", "list") {
			item := obj(v)
			id := hubLabel(item, "id", "name")
			if id != "" && !seen[id] {
				seen[id] = true
				result.Experts = append(result.Experts, item)
			}
		}
	}
	return result, nil
}
func (m expertManifest) categories() []hubCategory {
	counts := map[string]int{}
	items := slices.Clone(m.Categories)
	for _, v := range m.Experts {
		id := categoryID(nonNull(v["categoryId"], v["category"]))
		counts[id]++
		items = append(items, id)
	}
	out := slices.DeleteFunc(hubCategories("expert", items), func(c hubCategory) bool { return counts[c.ID] == 0 })
	cmp := collate.New(language.SimplifiedChinese)
	sort.SliceStable(out, func(i, j int) bool {
		if counts[out[i].ID] != counts[out[j].ID] {
			return counts[out[i].ID] > counts[out[j].ID]
		}
		return cmp.CompareString(out[i].Name, out[j].Name) < 0
	})
	return out
}
func resourceCard(kind string, v settingObject, categories []hubCategory) settingObject {
	slug := hubLabel(v, "id", "name")
	sub := hubLabel(v, "profession", "title")
	icon := hubLabel(v, "avatar", "icon")
	subs := []string{}
	ns := firstText(hubLabel(section(v, "namespace"), "handle"), hubText(v["namespace"]))
	if kind == "skill" {
		slug = hubLabel(v, "slug")
		sub = firstText(hubLabel(v, "ownerName"), hubLabel(section(v, "owner"), "displayName"), hubLabel(section(v, "namespace"), "displayName", "handle"))
		icon = hubLabel(v, "iconUrl", "icon", "emoji")
		for _, x := range hubArray(v, "subCategories") {
			if name := categoryName(kind, x, nil); name != "" {
				subs = append(subs, name)
			}
		}
	}
	img := hubImage(kind, icon)
	if img == "" && kind == "skill" {
		img = presetIcon(slug)
	}
	return settingObject{"slug": slug, "name": firstText(hubLabel(v, "displayName", "name"), slug), "subtitle": sub, "description": hubLabel(v, "summary_zh", "description_zh", "description", "summary"), "category": firstText(hubLabel(v, "categoryName"), categoryName(kind, nonNull(v["categoryId"], v["category"]), categories)), "subCategories": subs, "team": hubLabel(v, "expertType", "type") == "team", "namespace": ns, "version": firstText(hubLabel(section(v, "latestVersion"), "version"), hubLabel(v, "version")), "icon": img}
}
func listHub(ctx context.Context, kind string, q url.Values) (any, error) {
	page, _ := strconv.Atoi(q.Get("page"))
	page = max(1, page)
	size, _ := strconv.Atoi(q.Get("pageSize"))
	if size == 0 {
		size = 24
	}
	size = min(100, max(1, size))
	cards := q.Get("view") == "cards"
	if cards {
		size = 12
	}
	keyword := strings.TrimSpace(q.Get("keyword"))
	category := strings.TrimSpace(q.Get("category"))
	var cats []hubCategory
	total := 0
	items := []settingObject{}
	if kind == "skill" {
		params := url.Values{"page": {strconv.Itoa(page)}, "pageSize": {strconv.Itoa(size)}}
		if keyword != "" {
			params.Set("keyword", keyword)
		}
		if cards && category != "" {
			params.Set("category", category)
		}
		data, err := hubJSON(ctx, kind, "api/skills", params)
		if err != nil || !cards {
			return data, err
		}
		cats = skillCategories(ctx)
		if inner := section(data, "data"); inner != nil {
			data = inner
		}
		for _, v := range hubArray(data, "skills") {
			items = append(items, obj(v))
		}
		total = len(items)
		if n, err := strconv.Atoi(asText(data["total"])); err == nil {
			total = n
		}
	} else {
		m, err := getExperts(ctx)
		if err != nil || !cards {
			return m, err
		}
		cats = m.categories()
		for _, v := range m.Experts {
			id := categoryID(nonNull(v["categoryId"], v["category"]))
			if category != "" && id != category {
				continue
			}
			terms := []string{categoryName(kind, id, cats)}
			for _, k := range []string{"id", "displayName", "name", "profession", "description"} {
				terms = append(terms, hubText(v[k]))
			}
			if keyword == "" || slices.ContainsFunc(terms, func(s string) bool { return strings.Contains(strings.ToLower(s), strings.ToLower(keyword)) }) {
				items = append(items, v)
			}
		}
		total = len(items)
		start := min(page-1, total/size+1) * size
		items = items[min(total, start):min(total, start+size)]
	}
	out := make([]settingObject, len(items))
	for i, v := range items {
		out[i] = resourceCard(kind, v, cats)
	}
	return settingObject{"items": out, "categories": cats, "total": total, "page": page, "pageSize": size}, nil
}
