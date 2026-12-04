// The public transport is stateless Streamable HTTP with JSON responses.
// The control plane owns credentials and audit storage. Each MCP operation
// obtains its own current decision and sends an execution receipt.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strings"
	"time"
)

const maxReply = 2 << 20

type gateway struct {
	active         activeCalls
	receipts       string
	control        string
	secret         string
	upstreams      map[string]string
	upstreamTokens map[string]string
	client         *http.Client
}
type grant struct {
	PackageDigest string `json:"packageDigest"`
	denialCode    string
	AuditID       string            `json:"auditId"`
	Adapter       string            `json:"adapter"`
	User          string            `json:"user"`
	Org           string            `json:"org"`
	Credentials   map[string]string `json:"credentials"`
	Key           string            `json:"key"`
	Tools         []string          `json:"tools"`
	Prompts       []string          `json:"prompts"`
	SkillURIs     []string          `json:"skillUris"`
}
type operation struct {
	ID     json.RawMessage `json:"id"`
	Method string          `json:"method"`
	Params struct {
		Meta struct {
			Token json.RawMessage `json:"progressToken"`
		} `json:"_meta"`
		RequestID json.RawMessage `json:"requestId"`
		Name      string          `json:"name"`
		URI       string          `json:"uri"`
	} `json:"params"`
}

func limited(r io.Reader, limit int64) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(r, limit+1))
	if int64(len(data)) > limit {
		return nil, errors.New("response exceeds limit")
	}
	return data, err
}
func (g *gateway) controlRequest(ctx context.Context, path string, value any, result any) int {
	data, err := json.Marshal(value)
	if err != nil {
		return 500
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.control+"/internal/server-apps/"+path, bytes.NewReader(data))
	if err != nil {
		return 503
	}
	req.Header.Set("Authorization", "Bearer "+g.secret)
	req.Header.Set("Content-Type", "application/json")
	res, err := g.client.Do(req)
	if err != nil {
		return 503
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		if policy, ok := result.(*grant); ok && res.StatusCode == http.StatusForbidden {
			var refusal struct {
				Code string `json:"code"`
			}
			if json.NewDecoder(io.LimitReader(res.Body, 2048)).Decode(&refusal) == nil {
				policy.denialCode = refusal.Code
			}
		}
		return res.StatusCode
	}
	if result != nil && json.NewDecoder(io.LimitReader(res.Body, 256<<10)).Decode(result) != nil {
		return 502
	}
	return 200
}
func deny(w http.ResponseWriter, status int) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": http.StatusText(status)})
}

// Only advertise the published capability. The pinned release is authoritative
// even if a private MCP service adds more tools between two releases.
func projectReply(method string, data []byte, policy grant) ([]byte, string, error) {
	if len(data) == 0 {
		return data, "ok", nil
	}
	var envelope map[string]json.RawMessage
	if err := json.Unmarshal(data, &envelope); err != nil {
		return nil, "error", err
	}
	if envelope["error"] != nil {
		return data, "error", nil
	}
	var result map[string]json.RawMessage
	if err := json.Unmarshal(envelope["result"], &result); err != nil {
		return nil, "error", err
	}
	if string(result["isError"]) == "true" {
		return data, "error", nil
	}
	var list, field string
	var allowed []string
	switch method {
	case "tools/list":
		list, field, allowed = "tools", "name", policy.Tools
	case "prompts/list":
		list, field, allowed = "prompts", "name", policy.Prompts
	case "resources/list":
		list, field, allowed = "resources", "uri", policy.SkillURIs
	default:
		return data, "ok", nil
	}
	var items []map[string]json.RawMessage
	if err := json.Unmarshal(result[list], &items); err != nil {
		return nil, "error", err
	}
	kept := make([]map[string]json.RawMessage, 0, len(items))
	for _, item := range items {
		var name string
		if json.Unmarshal(item[field], &name) == nil && slices.Contains(allowed, name) {
			kept = append(kept, item)
		}
	}
	result[list], _ = json.Marshal(kept)
	envelope["result"], _ = json.Marshal(result)
	projected, err := json.Marshal(envelope)
	return projected, "ok", err
}

// Use the same canonical routing fields for the permission decision and the forwarded request.
// RawMessage keeps tool arguments and numeric IDs at their original precision.
func canonicalRequest(body []byte) ([]byte, error) {
	var envelope map[string]json.RawMessage
	if err := json.Unmarshal(body, &envelope); err != nil || envelope["method"] == nil {
		return nil, errors.New("invalid MCP request")
	}
	for key := range envelope {
		switch key {
		case "jsonrpc", "id", "method", "params":
		default:
			delete(envelope, key)
		}
	}
	if raw := envelope["params"]; raw != nil && string(raw) != "null" {
		var params map[string]json.RawMessage
		if err := json.Unmarshal(raw, &params); err != nil {
			return nil, err
		}
		for key := range params {
			if (strings.EqualFold(key, "name") && key != "name") || (strings.EqualFold(key, "uri") && key != "uri") {
				return nil, errors.New("invalid MCP parameter")
			}
		}
		normalized, err := json.Marshal(params)
		if err != nil {
			return nil, err
		}
		envelope["params"] = normalized
	}
	return json.Marshal(envelope)
}

var packageDigest = regexp.MustCompile(`^[0-9a-f]{64}$`)
var installationID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

func (g *gateway) serve(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "POST")
		deny(w, 405)
		return
	}
	if r.Header.Get("Origin") != "" {
		deny(w, 403)
		return
	}
	token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok || len(token) > 128 {
		deny(w, 401)
		return
	}
	body, err := limited(r.Body, 128<<10)
	if err != nil {
		deny(w, 413)
		return
	}
	body, err = canonicalRequest(body)
	var op operation
	if err != nil || json.Unmarshal(body, &op) != nil || op.Method == "" {
		deny(w, 400)
		return
	}
	var policy grant
	status := g.controlRequest(r.Context(), "authorize", map[string]string{"token": token, "instance": r.PathValue("instance"), "method": op.Method, "name": op.Params.Name, "uri": op.Params.URI}, &policy)
	if status == http.StatusForbidden && policy.denialCode == "tool_access_denied" && op.Method == "tools/call" {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"jsonrpc": "2.0", "id": op.ID,
			"result": map[string]any{
				"isError": true,
				"content": []map[string]string{{"type": "text", "text": "无权使用工具「" + op.Params.Name + "」。请向企业管理员申请此工具的使用权限。"}},
				"_meta":   map[string]string{"moss/errorCode": "tool_access_denied"},
			},
		})
		return
	}
	if status != 200 {
		deny(w, status)
		return
	}
	outcome := "unknown"
	if err := g.saveReceipt(receipt{policy.AuditID, outcome}); err != nil {
		deny(w, 503)
		return
	}
	defer func() {
		r := receipt{policy.AuditID, outcome}
		if err := g.saveReceipt(r); err != nil {
			log.Printf("cannot persist completion: %s", policy.AuditID)
		}
		if !g.deliver(r) {
			log.Printf("audit completion pending: %s", policy.AuditID)
		}
	}()
	if op.Method == "notifications/cancelled" {
		g.active.cancel(token, op.Params.RequestID)
		outcome = "ok"
		w.WriteHeader(202)
		return
	}
	ctx, done, err := g.active.start(r.Context(), token, op.ID, policy.Org, policy.User)
	if err != nil {
		outcome = "error"
		deny(w, 429)
		return
	}
	defer done()
	endpoint, ok := g.upstreams[policy.Adapter]
	if policy.PackageDigest != "" {
		id := r.PathValue("instance")
		if !installationID.MatchString(id) || !packageDigest.MatchString(policy.PackageDigest) {
			deny(w, 503)
			return
		}
		endpoint = "http://app-" + strings.ReplaceAll(id, "-", "") + "-" + policy.PackageDigest[:16] + ":8080/mcp"
		ok = true
	}
	if !ok {
		deny(w, 503)
		return
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		deny(w, 503)
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	if policy.Key != "" {
		req.Header.Set("Authorization", "Bearer "+policy.Key)
	}
	for name, value := range policy.Credentials {
		req.Header.Set("X-Moss-Credential-"+strings.ReplaceAll(name, "_", "-"), value)
	}
	req.Header.Set("X-Moss-Org", policy.Org)
	req.Header.Set("X-Moss-User", policy.User)
	req.Header.Set("X-Moss-Instance", r.PathValue("instance"))
	if key := g.upstreamTokens[policy.Adapter]; key != "" {
		req.Header.Set("X-Moss-Gateway-Token", key)
	}
	req.Header.Set("X-Request-Id", policy.AuditID)
	if version := r.Header.Get("Mcp-Protocol-Version"); version != "" {
		req.Header.Set("Mcp-Protocol-Version", version)
	}
	response, err := g.client.Do(req)
	if err != nil {
		deny(w, 502)
		return
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		outcome = "error"
		deny(w, 502)
		return
	}
	if strings.EqualFold(strings.TrimSpace(strings.SplitN(response.Header.Get("Content-Type"), ";", 2)[0]), "text/event-stream") {
		outcome, err = streamReply(w, response.Body, op, policy)
		return
	}
	data, err := limited(response.Body, maxReply)
	if err != nil {
		deny(w, 502)
		return
	}
	projected, result, err := projectReply(op.Method, data, policy)
	if err != nil {
		deny(w, 502)
		return
	}
	outcome = result
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(response.StatusCode)
	_, _ = w.Write(projected)
}
func main() {
	g := gateway{control: os.Getenv("MOSS_SERVER_APP_CONTROL_URL"), secret: os.Getenv("MOSS_SERVER_APP_GATEWAY_SECRET"),
		client: &http.Client{Timeout: 50 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
	if len(g.secret) < 32 || g.control == "" || json.Unmarshal([]byte(os.Getenv("MOSS_SERVER_APP_UPSTREAMS")), &g.upstreams) != nil {
		log.Fatal("control URL, gateway identity and upstream map are required")
	}
	if keys := os.Getenv("MOSS_SERVER_APP_UPSTREAM_TOKENS"); keys != "" && json.Unmarshal([]byte(keys), &g.upstreamTokens) != nil {
		log.Fatal("invalid upstream identities")
	}
	for _, endpoint := range g.upstreams {
		u, err := url.Parse(endpoint)
		if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil {
			log.Fatal("invalid configured MCP upstream")
		}
	}
	g.receipts = os.Getenv("MOSS_SERVER_APP_RECEIPT_DIR")
	if g.receipts != "" {
		if err := os.MkdirAll(g.receipts, 0700); err != nil {
			log.Fatal(err)
		}
		go func() {
			g.recoverReceipts()
			for range time.Tick(30 * time.Second) {
				g.recoverReceipts()
			}
		}()
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/api/v1/server-apps/{instance}/mcp", g.serve)
	addr := os.Getenv("MOSS_SERVER_APP_LISTEN")
	if addr == "" {
		addr = "127.0.0.1:43242"
	}
	log.Fatal((&http.Server{Addr: addr, Handler: mux, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 55 * time.Second}).ListenAndServe())
}
