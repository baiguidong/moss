// Private read-only knowledge MCP. Dataset grants are administered by the
// knowledge owner and evaluated before every search and citation read.
package main

import (
	"bytes"
	"context"
	"crypto/subtle"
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

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type principal struct{ org, employee, instance, key, requestID string }
type principalKey struct{}
type accessRule struct {
	Org      string   `json:"org"`
	Employee string   `json:"employee"`
	Instance string   `json:"instance"`
	Datasets []string `json:"datasets"`
}
type citation struct {
	Dataset  string `json:"dataset"`
	Document string `json:"document"`
	Chunk    string `json:"chunk"`
}
type hit struct {
	Citation citation `json:"citation"`
	Text     string   `json:"text"`
}
type answer struct {
	Hits []hit `json:"hits"`
}
type chunk struct {
	ID       string `json:"id"`
	Dataset  string `json:"dataset_id"`
	Document string `json:"document_id"`
	Content  string `json:"content"`
}
type backend struct {
	url, grants string
	client      *http.Client
}

var id = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)

func (b *backend) allowed(p principal) ([]string, error) {
	file, err := os.Open(b.grants)
	if err != nil {
		return nil, errors.New("知识库授权不可用")
	}
	defer file.Close()
	var rules []accessRule
	raw, err := io.ReadAll(io.LimitReader(file, (4<<20)+1))
	if err != nil || len(raw) > 4<<20 || json.Unmarshal(raw, &rules) != nil {
		return nil, errors.New("知识库授权配置无效")
	}
	var result []string
	for _, rule := range rules {
		if rule.Org == p.org && rule.Instance == p.instance && rule.Employee == p.employee {
			for _, dataset := range rule.Datasets {
				if !id.MatchString(dataset) {
					return nil, errors.New("知识库授权配置无效")
				}
				if !slices.Contains(result, dataset) {
					result = append(result, dataset)
				}
			}
		}
	}
	return result, nil
}

func (b *backend) request(ctx context.Context, p principal, method, path string, body io.Reader) ([]chunk, error) {
	req, err := http.NewRequestWithContext(ctx, method, b.url+path, body)
	if err != nil {
		return nil, errors.New("知识库请求无效")
	}
	req.Header.Set("Authorization", "Bearer "+p.key)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Request-Id", p.requestID)
	res, err := b.client.Do(req)
	if err != nil {
		return nil, errors.New("知识服务不可达")
	}
	defer res.Body.Close()
	var payload struct {
		Code *int `json:"code"`
		Data struct {
			Chunks []chunk `json:"chunks"`
		} `json:"data"`
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, (2<<20)+1))
	if err != nil || len(raw) > 2<<20 || res.StatusCode != 200 || json.Unmarshal(raw, &payload) != nil || payload.Code == nil || *payload.Code != 0 {
		return nil, errors.New("知识服务未能完成请求")
	}
	return payload.Data.Chunks, nil
}

func (b *backend) server() *mcp.Server {
	s := mcp.NewServer(&mcp.Implementation{Name: "moss.knowledge", Version: "1.0.0"}, nil)
	mcp.AddTool(s, &mcp.Tool{Name: "search_knowledge", Description: "在当前员工获准的知识库中检索，返回摘要及可重新打开的引用。"}, func(ctx context.Context, _ *mcp.CallToolRequest, input struct {
		Question string `json:"question"`
	}) (*mcp.CallToolResult, answer, error) { p := ctx.Value(principalKey{}).(principal); result := answer{Hits: []hit{}}; q := strings.TrimSpace(input.Question); if q == "" || len(q) > 4096 {
		return nil, result, errors.New("请输入有效问题")
	}; datasets, err := b.allowed(p); if err != nil || len(datasets) == 0 {
		return nil, result, err
	}; payload, _ := json.Marshal(map[string]any{"question": q, "dataset_ids": datasets, "page": 1, "page_size": 8}); chunks, err := b.request(ctx, p, http.MethodPost, "/retrieval", bytes.NewReader(payload)); if err != nil {
		return nil, result, err
	}; for _, c := range chunks {
		if !slices.Contains(datasets, c.Dataset) || !id.MatchString(c.Document) || !id.MatchString(c.ID) {
			return nil, answer{}, errors.New("检索服务返回了无效的来源范围")
		}
		excerpt := []rune(c.Content)
		result.Hits = append(result.Hits, hit{citation{c.Dataset, c.Document, c.ID}, string(excerpt[:min(400, len(excerpt))])})
		if len(result.Hits) == 8 {
			break
		}
	}; return nil, result, nil })
	mcp.AddTool(s, &mcp.Tool{Name: "read_citation", Description: "根据检索结果的引用读取原文，读取前重新检查访问权限。"}, func(ctx context.Context, _ *mcp.CallToolRequest, ref citation) (*mcp.CallToolResult, hit, error) {
		p := ctx.Value(principalKey{}).(principal)
		datasets, err := b.allowed(p)
		if err != nil {
			return nil, hit{}, err
		}
		if !slices.Contains(datasets, ref.Dataset) || !id.MatchString(ref.Dataset) || !id.MatchString(ref.Document) || !id.MatchString(ref.Chunk) {
			return nil, hit{}, errors.New("引用不可用")
		}
		chunks, err := b.request(ctx, p, http.MethodGet, "/datasets/"+ref.Dataset+"/documents/"+ref.Document+"/chunks?id="+url.QueryEscape(ref.Chunk)+"&page_size=1", nil)
		if err != nil {
			return nil, hit{}, err
		}
		for _, c := range chunks {
			if c.ID == ref.Chunk && (c.Dataset == "" || c.Dataset == ref.Dataset) && (c.Document == "" || c.Document == ref.Document) {
				return nil, hit{ref, c.Content}, nil
			}
		}
		return nil, hit{}, errors.New("引用不可用")
	})
	return s
}

func main() {
	b := backend{url: strings.TrimRight(os.Getenv("KNOWLEDGE_API_URL"), "/"), grants: os.Getenv("KNOWLEDGE_GRANTS_FILE"), client: &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
	serviceKey := os.Getenv("KNOWLEDGE_GATEWAY_TOKEN")
	endpoint, err := url.Parse(b.url)
	if err != nil || endpoint.Host == "" || (endpoint.Scheme != "https" && endpoint.Scheme != "http") || endpoint.User != nil || b.grants == "" || len(serviceKey) < 32 {
		log.Fatal("knowledge backend, grants file and gateway identity are required")
	}
	server := b.server()
	handler := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return server }, &mcp.StreamableHTTPOptions{Stateless: true, JSONResponse: true})
	mux := http.NewServeMux()
	mux.HandleFunc("POST /mcp", func(w http.ResponseWriter, r *http.Request) {
		if subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Moss-Gateway-Token")), []byte(serviceKey)) != 1 {
			http.Error(w, "Unauthorized", 401)
			return
		}
		key, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		p := principal{r.Header.Get("X-Moss-Org"), r.Header.Get("X-Moss-User"), r.Header.Get("X-Moss-Instance"), key, r.Header.Get("X-Request-Id")}
		if !ok || p.key == "" || p.org == "" || p.employee == "" || p.instance == "" || p.requestID == "" {
			http.Error(w, "Incomplete principal", 403)
			return
		}
		handler.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), principalKey{}, p)))
	})
	log.Fatal((&http.Server{Addr: ":43246", Handler: mux, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 20 * time.Second}).ListenAndServe())
}
