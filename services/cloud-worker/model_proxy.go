package main

import (
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"time"
)

var modelMethods = map[string]string{
	"/v1/models":                http.MethodGet,
	"/v1/messages":              http.MethodPost,
	"/v1/messages/count_tokens": http.MethodPost,
	"/v1/responses":             http.MethodPost,
	"/v1/chat/completions":      http.MethodPost,
	"/v1/images/generations":    http.MethodPost,
	"/v1/images/edits":          http.MethodPost,
}

func writeJSONError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": message})
}

// The model listener is shared by the private networks of personal computers.
// Keep only the API credentials and protocol headers understood by the Router.
func modelHandler(target *url.URL, transport http.RoundTripper) http.Handler {
	proxy := &httputil.ReverseProxy{
		Transport:     transport,
		FlushInterval: -1,
		Rewrite: func(r *httputil.ProxyRequest) {
			r.SetURL(target)
			headers := make(http.Header)
			for _, key := range []string{"Authorization", "X-Api-Key", "Anthropic-Version", "Anthropic-Beta", "Content-Type", "Accept"} {
				if values := r.In.Header.Values(key); len(values) > 0 {
					headers[key] = values
				}
			}
			r.Out.Header = headers
		},
		ModifyResponse: func(r *http.Response) error {
			headers := http.Header{"Cache-Control": {"no-store"}}
			for _, key := range []string{"Content-Type", "Content-Encoding", "Retry-After", "Request-Id", "X-Request-Id"} {
				if values := r.Header.Values(key); len(values) > 0 {
					headers[key] = values
				}
			}
			r.Header = headers
			return nil
		},
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, _ error) {
			writeJSONError(w, http.StatusBadGateway, "Router connection failed")
		},
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if modelMethods[r.URL.EscapedPath()] != r.Method {
			writeJSONError(w, http.StatusNotFound, "Unknown model endpoint")
			return
		}
		if r.Header.Get("Authorization") == "" && r.Header.Get("X-Api-Key") == "" {
			writeJSONError(w, http.StatusUnauthorized, "Missing model credential")
			return
		}
		proxy.ServeHTTP(w, r)
	})
}

func modelTransport(b binding) (*http.Transport, error) {
	roots, err := x509.SystemCertPool()
	if err != nil {
		return nil, err
	}
	extra := b.ControlCA
	if extra == "" {
		if path := os.Getenv("MOSS_WORKER_CONTROL_CA"); path != "" {
			data, err := os.ReadFile(path)
			if err != nil {
				return nil, err
			}
			extra = string(data)
		}
	}
	if extra != "" && !roots.AppendCertsFromPEM([]byte(extra)) {
		return nil, errors.New("invalid control CA")
	}
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = nil
	transport.DisableCompression = true
	transport.TLSClientConfig = &tls.Config{RootCAs: roots, MinVersion: tls.VersionTLS12}
	return transport, nil
}

func serveModels(b binding, done chan<- error) (*http.Server, string, error) {
	target, err := url.Parse(b.Control)
	if err != nil {
		return nil, "", err
	}
	transport, err := modelTransport(b)
	if err != nil {
		return nil, "", err
	}
	host := os.Getenv("MOSS_WEB_HOST")
	port := os.Getenv("MOSS_CLOUD_MODEL_PORT")
	if port == "" {
		port = "43129"
	}
	listener, err := net.Listen("tcp", net.JoinHostPort(host, port))
	if err != nil {
		return nil, "", err
	}
	server := &http.Server{Handler: modelHandler(target, transport), ReadHeaderTimeout: 10 * time.Second}
	server.RegisterOnShutdown(transport.CloseIdleConnections)
	_, port, err = net.SplitHostPort(listener.Addr().String())
	if err != nil {
		listener.Close()
		return nil, "", err
	}
	go func() { done <- server.Serve(listener) }()
	return server, "http://" + net.JoinHostPort("moss-cloud-gateway", port), nil
}
