// A private MCP gateway behind the authenticated Moss control plane.
package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type principal struct{ org, user, key string }
type principalKey struct{}
type expense struct {
	ID        string `json:"expenseId"`
	Amount    int    `json:"amount"`
	Currency  string `json:"currency"`
	Status    string `json:"status"`
	Synthetic bool   `json:"synthetic"`
}
type emptyInput struct{}

const skillURI = "moss-skill://finance/expense-status/SKILL.md"

func financeServer(upstream, version string) *mcp.Server {
	client := &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	server := mcp.NewServer(&mcp.Implementation{Name: "moss.finance-demo", Version: version}, &mcp.ServerOptions{Instructions: "查询演示报销时，先读取报销查询 Skill，再调用 expense_status。"})
	mcp.AddTool(server, &mcp.Tool{Name: "expense_status", Description: "查询当前登录员工自己的演示报销进度。"}, func(ctx context.Context, _ *mcp.CallToolRequest, _ emptyInput) (*mcp.CallToolResult, expense, error) {
		p, ok := ctx.Value(principalKey{}).(principal)
		if !ok {
			return nil, expense{}, errors.New("缺少员工身份")
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, upstream+"/me/expense", nil)
		if err != nil {
			return nil, expense{}, errors.New("财务服务未配置")
		}
		req.Header.Set("Authorization", "Bearer "+p.key)
		req.Header.Set("X-Moss-User", p.user)
		req.Header.Set("X-Moss-Org", p.org)
		res, err := client.Do(req)
		if err != nil {
			return nil, expense{}, errors.New("财务服务不可达")
		}
		defer res.Body.Close()
		var value expense
		if res.StatusCode != 200 || json.NewDecoder(io.LimitReader(res.Body, 8192)).Decode(&value) != nil || value.ID == "" {
			return nil, expense{}, errors.New("财务服务未返回报销记录")
		}
		return nil, value, nil
	})
	server.AddResource(&mcp.Resource{Name: "报销查询", URI: skillURI, MIMEType: "text/markdown"}, func(ctx context.Context, req *mcp.ReadResourceRequest) (*mcp.ReadResourceResult, error) {
		return &mcp.ReadResourceResult{Contents: []*mcp.ResourceContents{{URI: skillURI, MIMEType: "text/markdown", Text: "# 报销查询\n调用 expense_status 查询当前员工，向员工展示单号、金额和审核进度，注明数据为演示记录。"}}}, nil
	})
	server.AddPrompt(&mcp.Prompt{Name: "explain_expense", Description: "解释我的报销进度"}, func(ctx context.Context, req *mcp.GetPromptRequest) (*mcp.GetPromptResult, error) {
		return &mcp.GetPromptResult{Messages: []*mcp.PromptMessage{{Role: "user", Content: &mcp.TextContent{Text: "请按报销查询 Skill 说明我的演示报销进度。"}}}}, nil
	})
	if version == "2.0.0" {
		const uri = "moss-skill://finance/expense-policy/SKILL.md"
		const policy = "演示报销制度：员工提交报销时需附发票。"
		mcp.AddTool(server, &mcp.Tool{Name: "expense_policy", Description: "查看演示企业报销制度。"}, func(context.Context, *mcp.CallToolRequest, emptyInput) (*mcp.CallToolResult, any, error) {
			return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: policy}}}, nil, nil
		})
		server.AddResource(&mcp.Resource{Name: "报销制度", URI: uri, MIMEType: "text/markdown"}, func(context.Context, *mcp.ReadResourceRequest) (*mcp.ReadResourceResult, error) {
			return &mcp.ReadResourceResult{Contents: []*mcp.ResourceContents{{URI: uri, MIMEType: "text/markdown", Text: "# 报销制度\n使用 expense_policy 查看企业报销制度。"}}}, nil
		})
	}
	return server
}

func main() {
	secret := os.Getenv("FINANCE_DEMO_KEY")
	upstream := os.Getenv("MOSS_FINANCE_DEMO_UPSTREAM")
	if len(secret) == 0 || upstream == "" {
		log.Fatal("gateway identity and finance upstream required")
	}
	version := os.Getenv("MOSS_FINANCE_DEMO_VERSION")
	if version == "" {
		version = "1.0.0"
	}
	server := financeServer(upstream, version)
	handler := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return server }, &mcp.StreamableHTTPOptions{Stateless: true, JSONResponse: version != "2.0.0"})
	mux := http.NewServeMux()
	mux.HandleFunc("/mcp", func(w http.ResponseWriter, r *http.Request) {
		if subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+secret)) != 1 {
			http.Error(w, "Unauthorized", 401)
			return
		}
		p := principal{org: r.Header.Get("X-Moss-Org"), user: r.Header.Get("X-Moss-User"), key: secret}
		if p.org == "" || p.user == "" || p.key == "" {
			http.Error(w, "Missing execution context", 403)
			return
		}
		handler.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), principalKey{}, p)))
	})
	addr := os.Getenv("MOSS_FINANCE_DEMO_LISTEN")
	if addr == "" {
		addr = "127.0.0.1:43245"
	}
	s := &http.Server{Addr: addr, Handler: mux, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second}
	log.Fatal(s.ListenAndServe())
}
