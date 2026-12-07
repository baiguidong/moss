package main

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"net/url"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

var hubComponent = regexp.MustCompile("^[a-zA-Z0-9._-]+$")

func readExpertBundle(data []byte) (map[string][]byte, error) {
	gzipReader, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	defer gzipReader.Close()
	reader := tar.NewReader(io.LimitReader(gzipReader, 256<<20))
	files := map[string][]byte{}
	for {
		header, err := reader.Next()
		if err == io.EOF {
			return files, nil
		}
		if err != nil {
			return nil, err
		}
		name := strings.TrimPrefix(header.Name, "./")
		if header.Typeflag != tar.TypeReg || !filepath.IsLocal(name) || strings.ContainsAny(name, "\\:") || strings.Contains(name, "..") || filepath.Clean(name) != name {
			continue
		}
		contents, err := io.ReadAll(reader)
		if err != nil {
			return nil, err
		}
		files[name] = contents
		if strings.HasPrefix(name, "agents/") {
			files[".moss/"+name] = contents
		}
	}
}
func expertPackage(ctx context.Context, expert settingObject) ([]byte, error) {
	prompt := hubLabel(expert, "promptFile", "prompt_file", "prompt")
	if prompt == "" {
		return nil, errors.New("Expert does not provide a prompt file")
	}
	plugin := hubLabel(expert, "plugin")
	files := map[string][]byte{}
	if hubComponent.MatchString(plugin) {
		if raw, err := hubFetch(ctx, "expert", "bundles/"+url.PathEscape(plugin)+".tar.gz", nil, false); err == nil {
			if bundle, err := readExpertBundle(raw); err == nil {
				files = bundle
			}
		}
	}
	getPrompt := func(path string) ([]byte, error) {
		path = strings.TrimLeft(strings.TrimSpace(path), "/")
		if !filepath.IsLocal(path) || strings.ContainsAny(path, "\\") || strings.Contains(path, "..") {
			return nil, errors.New("Invalid hub resource path")
		}
		local := strings.TrimPrefix(path, "plugins/"+plugin+"/")
		if data, ok := files[local]; ok {
			return data, nil
		}
		parts := strings.Split(path, "/")
		for i, p := range parts {
			parts[i] = url.PathEscape(p)
		}
		return hubFetch(ctx, "expert", strings.Join(parts, "/"), nil, false)
	}
	primary, err := getPrompt(prompt)
	if err != nil {
		return nil, err
	}
	files["assistant.md"] = primary
	members := []settingObject{}
	for _, v := range hubArray(expert, "members") {
		item := obj(v)
		id := hubLabel(item, "agentName", "id")
		if !hubComponent.MatchString(id) || id == "." || id == ".." {
			return nil, errors.New("Invalid expert member")
		}
		local := "agents/" + id + ".md"
		b, err := getPrompt(firstText(hubLabel(item, "promptFile", "prompt"), "plugins/"+plugin+"/"+local))
		if err != nil {
			return nil, err
		}
		files[local] = b
		files[".moss/"+local] = b
		members = append(members, settingObject{"id": id, "agent_name": id, "name": firstText(hubLabel(item, "name"), id), "displayName": firstText(hubLabel(item, "displayName"), id), "description": hubLabel(item, "description"), "profession": hubLabel(item, "profession"), "role": hubLabel(item, "role"), "promptFile": local, "localPromptFile": local, "runtimePromptFile": ".moss/" + local})
	}
	files["_moss_meta.json"], err = json.Marshal(settingObject{"id": nonNull(expert["id"], expert["name"]), "name": nonNull(expert["name"], expert["id"]), "display_name": hubLabel(expert, "displayName", "display_name", "name", "id"), "description": hubLabel(expert, "description", "profession"), "kind": "expert", "expert_type": firstText(hubLabel(expert, "expertType", "type", "expert_type"), "agent"), "plugin": plugin, "members": members, "skills": hubArray(expert, "skills")})
	if err != nil {
		return nil, err
	}
	var result bytes.Buffer
	z := zip.NewWriter(&result)
	for _, name := range slices.Sorted(maps.Keys(files)) {
		w, err := z.Create(name)
		if err != nil {
			return nil, err
		}
		if _, err = w.Write(files[name]); err != nil {
			return nil, err
		}
	}
	err = z.Close()
	return result.Bytes(), err
}
func prepareHubInstall(ctx context.Context, kind string, f settingObject) ([]byte, error) {
	slug := strings.TrimSpace(firstText(f["slug"], f["id"]))
	if slug == "" {
		return nil, problem(400, "Missing hub resource id")
	}
	f["slug"] = slug
	set := func(key, value string) {
		if asText(f[key]) == "" {
			f[key] = value
		}
	}
	f["dependencies"] = []string{}
	if kind == "skill" {
		query := url.Values{}
		if ns := asText(f["namespace"]); ns != "" {
			query.Set("namespace", ns)
		}
		detail, err := hubJSON(ctx, kind, "api/v1/skills/"+url.PathEscape(slug), query)
		if err != nil {
			return nil, err
		}
		item := section(detail, "skill")
		if item == nil {
			item = detail
		}
		set("version", firstText(hubLabel(section(detail, "latestVersion"), "version"), hubLabel(item, "version"), "1.0.0"))
		if f["name"] == slug {
			delete(f, "name")
		}
		set("name", firstText(hubLabel(item, "name", "slug"), slug))
		set("display_name", firstText(hubLabel(item, "displayName", "display_name"), f["name"]))
		set("description", hubLabel(item, "description_zh", "summary_zh", "description", "summary"))
		set("icon", hubLabel(item, "iconUrl", "icon"))
		cat := f["category"]
		if asText(cat) == "" {
			cat = item["category"]
		}
		f["category"] = categoryName(kind, cat, skillCategories(ctx))
		f["metadata"] = settingObject{"source": "skillhub", "sourceId": firstText(item["id"], slug), "namespace": nonNull(f["namespace"], item["namespace"])}
		query.Set("slug", slug)
		query.Set("version", asText(f["version"]))
		return hubFetch(ctx, kind, "api/v1/download", query, false)
	}
	manifest, err := getExperts(ctx)
	if err != nil {
		return nil, err
	}
	for _, item := range manifest.Experts {
		if hubLabel(item, "id", "name") != slug {
			continue
		}
		set("version", firstText(hubLabel(item, "version", "updatedAt"), "1.0.0"))
		if f["name"] == slug {
			delete(f, "name")
		}
		set("name", firstText(hubLabel(item, "name", "id"), slug))
		set("display_name", firstText(hubLabel(item, "displayName", "display_name"), f["name"]))
		set("description", hubLabel(item, "description", "profession"))
		set("icon", hubLabel(item, "avatar", "icon"))
		set("category", firstText(hubLabel(item, "categoryName"), categoryName(kind, nonNull(item["categoryId"], item["category"]), manifest.categories())))
		f["dependencies"] = resourceStrings(item["dependencies"])
		f["metadata"] = settingObject{"source": "experthub", "sourceId": firstText(item["id"], slug)}
		return expertPackage(ctx, item)
	}
	return nil, errors.New("Expert not found")
}
