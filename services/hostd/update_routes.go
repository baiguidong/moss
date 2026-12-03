package main

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const maxUpdateMetadata = 4 << 20

func trustedUpdateURL(u *url.URL, api bool) bool {
	if u.Scheme != "https" || u.User != nil || (u.Port() != "" && u.Port() != "443") {
		return false
	}
	switch u.Hostname() {
	case "github.com", "objects.githubusercontent.com", "github-releases.githubusercontent.com", "release-assets.githubusercontent.com":
		return true
	case "api.github.com":
		return api
	}
	return false
}
func nativeUpdateRead(ctx context.Context) readRelease {
	return func(address string, api bool) ([]byte, int, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
		if err != nil {
			return nil, 0, err
		}
		if !trustedUpdateURL(req.URL, api) {
			return nil, 0, errors.New("更新地址不受信任。")
		}
		req.Header.Set("User-Agent", "Moss")
		req.Header.Set("Accept", "*/*")
		if api {
			req.Header.Set("Accept", "application/vnd.github+json")
		}
		client := http.Client{CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) > 5 {
				return errors.New("更新下载重定向次数过多。")
			}
			if !trustedUpdateURL(req.URL, api) {
				return errors.New("更新地址不受信任。")
			}
			return nil
		}}
		res, err := client.Do(req)
		if err != nil {
			return nil, 0, err
		}
		defer res.Body.Close()
		if res.StatusCode < 200 || res.StatusCode >= 300 {
			return nil, res.StatusCode, fmt.Errorf("更新请求失败（HTTP %d），请稍后重试。", res.StatusCode)
		}
		data, err := io.ReadAll(io.LimitReader(res.Body, maxUpdateMetadata+1))
		if len(data) > maxUpdateMetadata {
			return nil, 0, errors.New("更新元数据过大。")
		}
		return data, res.StatusCode, err
	}
}

func (s *service) beginUpdate(w http.ResponseWriter) bool {
	s.mu.Lock()
	if s.stopping {
		s.mu.Unlock()
		respond(w, 503, map[string]string{"code": "service_stopping"})
		return false
	}
	s.active++
	s.mu.Unlock()
	return true
}
func (s *service) endUpdate() { s.mu.Lock(); s.active--; s.lastUse = time.Now(); s.mu.Unlock() }

func (s *service) updateDiscovery(w http.ResponseWriter, r *http.Request) {
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	withdraw := strings.HasSuffix(r.URL.Path, "/withdrawn")
	duration := 30 * time.Second
	if withdraw {
		duration = 15 * time.Second
	}
	ctx, cancel := context.WithTimeout(r.Context(), duration)
	defer cancel()
	ctl := http.NewResponseController(w)
	deadline, _ := ctx.Deadline()
	ctl.SetReadDeadline(deadline)
	ctl.SetWriteDeadline(deadline.Add(time.Second))
	// The ordinary JSON API fetches through Go. Desktop supplies its Electron
	// session transport on this same request for PAC, certificates and redirects.
	bridge := r.Header.Get("Content-Type") == "application/x-ndjson"
	reader := bufio.NewReader(io.LimitReader(r.Body, 8193))
	var q updateQuery
	if bridge {
		if err := ctl.EnableFullDuplex(); err != nil {
			respond(w, 500, map[string]string{"code": "duplex_unavailable"})
			return
		}
		reader = bufio.NewReaderSize(r.Body, 8192)
	}
	var data []byte
	var err error
	if bridge {
		data, err = reader.ReadSlice('\n')
	} else {
		data, err = io.ReadAll(reader)
	}
	if err != nil || len(data) > 8192 || json.Unmarshal(data, &q) != nil || (withdraw && (q.Tag == "" || q.Size <= 0 || q.Name == "")) {
		respond(w, 400, map[string]string{"code": "invalid_update_query"})
		return
	}
	read := nativeUpdateRead(ctx)
	if bridge {
		w.Header().Set("Content-Type", "application/x-ndjson")
		w.Header().Set("Cache-Control", "no-store")
		replies := bufio.NewScanner(reader)
		replies.Buffer(make([]byte, 4096), 6*maxUpdateMetadata+8192)
		defer ctl.Flush()
		read = func(address string, api bool) ([]byte, int, error) {
			if err := json.NewEncoder(w).Encode(map[string]any{"url": address, "api": api}); err != nil {
				return nil, 0, err
			}
			if err := ctl.Flush(); err != nil {
				return nil, 0, err
			}
			if !replies.Scan() {
				return nil, 0, errors.New("桌面网络连接已中断。")
			}
			var reply struct {
				Body   string `json:"body"`
				Status int    `json:"status"`
				Error  string `json:"error"`
			}
			if json.Unmarshal(replies.Bytes(), &reply) != nil || len(reply.Body) > maxUpdateMetadata {
				return nil, 0, errors.New("更新元数据过大或格式错误。")
			}
			if reply.Error != "" {
				return nil, reply.Status, errors.New(reply.Error)
			}
			return []byte(reply.Body), reply.Status, nil
		}
	}
	var result any
	if withdraw {
		result = updateWithdrawn(q, read)
	} else {
		result, err = discoverUpdate(q, read)
	}
	if err != nil {
		if bridge {
			json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
		} else {
			respond(w, 502, map[string]string{"code": "update_check_failed", "message": err.Error()})
		}
		return
	}
	if bridge {
		json.NewEncoder(w).Encode(map[string]any{"result": result})
	} else {
		respond(w, 200, result)
	}
}
