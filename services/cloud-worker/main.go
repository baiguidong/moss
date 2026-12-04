// The node terminates pinned mutual TLS and runs the existing cloud runtime on
// the local Docker engine. No Docker API is exposed over the network.
package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"sync"
	"syscall"
	"time"
)

type binding struct {
	ControlCA   string `json:"controlCA,omitempty"`
	Certificate string `json:"certificate"`
	Origin      string `json:"origin"`
	Control     string `json:"control"`
	Preview     string `json:"preview"`
}
type worker struct {
	mu    sync.RWMutex
	dir   string
	peer  []byte
	bound chan binding
	proxy *httputil.ReverseProxy
}

func certificate(s string) (*x509.Certificate, error) {
	p, _ := pem.Decode([]byte(s))
	if p == nil {
		return nil, errors.New("invalid client certificate")
	}
	return x509.ParseCertificate(p.Bytes)
}
func origin(s string) bool {
	u, e := url.Parse(s)
	return e == nil && u.Scheme == "https" && u.Host != "" && u.User == nil && u.Path == "" && u.RawQuery == "" && u.Fragment == ""
}
func (w *worker) pair(rw http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(rw, "method", 405)
		return
	}
	var input struct {
		binding
		Code string `json:"code"`
	}
	if json.NewDecoder(http.MaxBytesReader(rw, r.Body, 16384)).Decode(&input) != nil {
		http.Error(rw, "invalid pairing", 400)
		return
	}
	cert, e := certificate(input.Certificate)
	if e != nil || !origin(input.Origin) || !origin(input.Control) {
		http.Error(rw, "invalid endpoints or certificate", 400)
		return
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.peer != nil {
		http.Error(rw, "already paired", 409)
		return
	}
	codeFile := filepath.Join(w.dir, "pair-code")
	if input.ControlCA != "" {
		if _, err := certificate(input.ControlCA); err != nil {
			http.Error(rw, "invalid control certificate", 400)
			return
		}
		codeFile = filepath.Join(w.dir, "join-code")
	}
	info, e := os.Stat(codeFile)
	if e != nil || time.Since(info.ModTime()) > 15*time.Minute {
		http.Error(rw, "pairing expired", 403)
		return
	}
	code, e := os.ReadFile(codeFile)
	a, b := sha256.Sum256(bytes.TrimSpace(code)), sha256.Sum256([]byte(input.Code))
	if e != nil || input.Code == "" || subtle.ConstantTimeCompare(a[:], b[:]) != 1 {
		http.Error(rw, "invalid pairing", 403)
		return
	}
	data, _ := json.Marshal(input.binding)
	dest := filepath.Join(w.dir, "binding.json")
	if e = os.WriteFile(dest+".tmp", data, 0600); e == nil {
		e = os.Rename(dest+".tmp", dest)
	}
	if e != nil {
		http.Error(rw, "could not persist binding", 500)
		return
	}
	w.peer = cert.Raw
	os.Remove(codeFile)
	w.bound <- input.binding
	rw.WriteHeader(204)
}
func (w *worker) ServeHTTP(rw http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/v1/pair" {
		w.pair(rw, r)
		return
	}
	w.mu.RLock()
	authorized := len(r.TLS.PeerCertificates) == 1 && bytes.Equal(w.peer, r.TLS.PeerCertificates[0].Raw) && time.Now().Before(r.TLS.PeerCertificates[0].NotAfter)
	w.mu.RUnlock()
	if !authorized {
		http.Error(rw, "worker certificate required", 403)
		return
	}
	if r.URL.Path == "/v1/paired" && r.Method == http.MethodGet {
		rw.WriteHeader(http.StatusNoContent)
		return
	}
	w.proxy.ServeHTTP(rw, r)
}
func run() error {
	dir := workerDir()
	upstream, _ := url.Parse("http://127.0.0.1:43128")
	w := &worker{dir: dir, bound: make(chan binding, 1), proxy: httputil.NewSingleHostReverseProxy(upstream)}
	if clientCert := os.Getenv("MOSS_LOCAL_CONTROL_CERT"); clientCert != "" {
		public, err := os.ReadFile(clientCert)
		if err != nil {
			return err
		}
		cert, err := certificate(string(public))
		if err != nil {
			return err
		}
		endpoint := os.Getenv("MOSS_WEB_ORIGIN")
		if !origin(endpoint) {
			return errors.New("expected HTTPS control origin")
		}
		w.peer = cert.Raw
		w.bound <- binding{Certificate: string(public), Origin: endpoint, Control: endpoint, Preview: os.Getenv("MOSS_WEB_PREVIEW_DOMAIN")}
	} else if data, e := os.ReadFile(filepath.Join(dir, "binding.json")); e == nil {
		var b binding
		if e = json.Unmarshal(data, &b); e != nil {
			return e
		}
		cert, e := certificate(b.Certificate)
		if e != nil {
			return e
		}
		w.peer = cert.Raw
		w.bound <- b
	} else if !os.IsNotExist(e) {
		return e
	}
	srv := &http.Server{Addr: ":9443", Handler: w, ReadHeaderTimeout: 10 * time.Second, TLSConfig: &tls.Config{MinVersion: tls.VersionTLS13, ClientAuth: tls.RequestClientCert}}
	serviceDone := make(chan error, 1)
	go func() {
		serviceDone <- srv.ListenAndServeTLS(filepath.Join(dir, "server.crt"), filepath.Join(dir, "server.key"))
	}()
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt, syscall.SIGTERM)
	defer signal.Stop(sig)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var child *exec.Cmd
	childDone := make(chan error, 1)
	for {
		select {
		case b := <-w.bound:
			child = exec.Command("node", "/opt/moss/cloud/worker-runtime.mjs")
			child.Env = append(os.Environ(), "MOSS_WEB_ORIGIN="+b.Origin, "MOSS_WEB_AUTH_SERVER="+b.Control, "MOSS_CLOUD_MODEL_UPSTREAM="+b.Control, "MOSS_WEB_PREVIEW_DOMAIN="+b.Preview, "MOSS_CLOUD_NODE_RUNTIME=1")
			if b.ControlCA != "" {
				caPath := filepath.Join(dir, "joined-control-ca.pem")
				if e := os.WriteFile(caPath, []byte(b.ControlCA), 0644); e != nil {
					return e
				}
				child.Env = append(child.Env, "NODE_EXTRA_CA_CERTS="+caPath)
			}
			child.Stdout = os.Stdout
			child.Stderr = os.Stderr
			if e := child.Start(); e != nil {
				return e
			}
			go scheduleChecks(ctx)
			go func(cmd *exec.Cmd) { childDone <- cmd.Wait() }(child)
		case e := <-childDone:
			return fmt.Errorf("node runtime exited: %v", e)
		case e := <-serviceDone:
			return e
		case <-sig:
			cancel()
			srv.Close()
			if child != nil {
				child.Process.Signal(syscall.SIGTERM)
				select {
				case <-childDone:
				case <-time.After(30 * time.Second):
					child.Process.Kill()
					<-childDone
				}
			}
			return nil
		}
	}
}
func main() {
	if len(os.Args) > 1 {
		args := os.Args[2:]
		if os.Args[1] != "join" || len(args) != 2 || args[0] != "--ticket" {
			log.Fatal("usage: moss-cloud-worker join --ticket <ticket>")
		}
		if err := join(workerDir(), args[1]); err != nil {
			log.Fatal(err)
		}
		return
	}
	if e := run(); e != nil {
		log.Fatal(e)
	}
}
