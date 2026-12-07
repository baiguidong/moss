package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var appID = regexp.MustCompile("^[A-Za-z0-9_-]+$")

func proxyApp(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		w.Header().Set("Allow", "POST")
		w.WriteHeader(405)
		return
	}
	if !appID.MatchString(r.PathValue("instance")) {
		sendError(w, &apiError{404, "Not found", false})
		return
	}
	if r.Header.Get("Origin") != "" {
		sendError(w, &apiError{403, "MCP 应由会话宿主访问", false})
		return
	}
	target, err := url.Parse(os.Getenv("MOSS_SERVER_APP_GATEWAY_URL"))
	if err != nil || target.Host == "" {
		sendError(w, &apiError{503, "企业网关未配置", false})
		return
	}
	input, err := readLimitedObject(w, r, 128<<10)
	if err != nil {
		sendError(w, err)
		return
	}
	if input == nil {
		input = map[string]json.RawMessage{}
	}
	body, err := json.Marshal(input)
	if err != nil {
		sendError(w, err)
		return
	}
	target.Path = r.URL.Path
	target.RawQuery = ""
	target.Fragment = ""
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "POST", target.String(), bytes.NewReader(body))
	if err != nil {
		sendError(w, err)
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	req.Header.Set("Authorization", "Bearer "+bearer(r))
	if v := r.Header.Get("Mcp-Protocol-Version"); v != "" {
		req.Header.Set("Mcp-Protocol-Version", v)
	}
	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return errors.New("unexpected gateway redirect") }}
	res, err := client.Do(req)
	if err != nil {
		sendError(w, err)
		return
	}
	defer res.Body.Close()
	stream := strings.HasPrefix(res.Header.Get("Content-Type"), "text/event-stream")
	contentType := "application/json"
	if stream {
		contentType = "text/event-stream"
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(res.StatusCode)
	if !stream {
		_, _ = io.Copy(w, res.Body)
		return
	}
	controller := http.NewResponseController(w)
	if err := controller.Flush(); err != nil {
		return
	}
	buf := make([]byte, 32<<10)
	for {
		n, err := res.Body.Read(buf)
		if n > 0 {
			if _, err := w.Write(buf[:n]); err != nil {
				return
			}
			if err := controller.Flush(); err != nil {
				return
			}
		}
		if err != nil {
			return
		}
	}
}

var assetTypes = map[string]string{
	".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".ico": "image/x-icon", ".jpeg": "image/jpeg", ".jpg": "image/jpeg", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".map": "application/json; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8", ".webp": "image/webp",
}

func adminHandler(c config) http.HandlerFunc {
	base := os.Getenv("MOSS_SERVER_ASSET_ROOT")
	if base == "" {
		base = os.Getenv("MOSS_SERVER_HOME")
		if base == "" {
			home, _ := os.UserHomeDir()
			base = filepath.Join(home, ".moss", "server")
		}
	}
	dir := filepath.Join(base, "admin", "dist")
	return func(w http.ResponseWriter, r *http.Request) {
		root, err := os.OpenRoot(dir)
		if err != nil {
			sendError(w, &apiError{503, "Admin UI is not built. Run `pnpm --dir admin run build`.", false})
			return
		}
		defer root.Close()
		if _, err := root.Stat("index.html"); err != nil {
			sendError(w, &apiError{503, "Admin UI is not built. Run `pnpm --dir admin run build`.", false})
			return
		}
		path := strings.TrimPrefix(strings.TrimPrefix(r.URL.Path, "/admin"), "/")
		if path == "" {
			path = "index.html"
		}
		if !filepath.IsLocal(path) {
			sendError(w, &apiError{403, "Forbidden", false})
			return
		}
		file, err := root.Open(path)
		if err == nil {
			defer file.Close()
		}
		var info os.FileInfo
		if err == nil {
			info, err = file.Stat()
		}
		if err != nil || !info.Mode().IsRegular() {
			if strings.Contains(path, ".") {
				sendError(w, &apiError{404, "Not found", false})
				return
			}
			path = "index.html"
			file, err = root.Open(path)
			if err != nil {
				sendError(w, err)
				return
			}
			defer file.Close()
			info, err = file.Stat()
			if err != nil {
				sendError(w, err)
				return
			}
		}
		typ := assetTypes[strings.ToLower(filepath.Ext(path))]
		if typ == "" {
			typ = "application/octet-stream"
		}
		w.Header().Set("Content-Type", typ)
		w.Header().Set("Content-Length", strconv.FormatInt(info.Size(), 10))
		w.WriteHeader(200)
		if r.Method != "HEAD" {
			_, _ = io.Copy(w, file)
		}
	}
}
