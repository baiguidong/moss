package main

import (
	"bufio"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestDownloadValidation(t *testing.T) {
	payload := "Moss package"
	origin := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/ok":
			io.WriteString(w, payload)
		case "/short":
			io.WriteString(w, payload[:2])
		case "/broken":
			w.Header().Set("Content-Length", fmt.Sprint(len(payload)))
			io.WriteString(w, "x")
		case "/oversize":
			w.(http.Flusher).Flush()
			io.WriteString(w, payload+payload)
		case "/downgrade":
			http.Redirect(w, r, "http://example.org/file", 302)
		default:
			http.Redirect(w, r, "/ok", 307)
		}
	}))
	defer origin.Close()
	d, err := newJobStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	d.client.Transport = origin.Client().Transport
	for _, tc := range []struct {
		path, code string
		badHash    bool
	}{
		{"/ok", "", false}, {"/redirect", "", false}, {"/ok", "digest_mismatch", true}, {"/short", "size_mismatch", false}, {"/broken", "download_failed", false}, {"/oversize", "size_mismatch", false}, {"/downgrade", "download_failed", false},
	} {
		t.Run(tc.path+tc.code, func(t *testing.T) {
			hash := fmt.Sprintf("%x", sha256.Sum256([]byte(payload)))
			key := fmt.Sprintf("%x", sha256.Sum256([]byte(t.Name())))
			spec := downloadSpec{"download", key, key, origin.URL + tc.path, int64(len(payload)), hash}
			if tc.badHash {
				spec.Hash = strings.Repeat("0", 64)
			}
			done := make(chan struct{})
			job, status, code := d.submit(key, spec, func() { close(done) })
			if status != 202 {
				t.Fatal(status, code)
			}
			select {
			case <-done:
			case <-time.After(4 * time.Second):
				t.Fatal("timeout")
			}
			result := d.items[job.ID]
			if result.Status.Error != tc.code {
				t.Fatal(result.Status)
			}
			if tc.code != "" && (result.Status.Artifact != "" || result.Status.State != "failed") {
				t.Fatal(result.Status)
			}
			if tc.code == "" && result.Status.State != "succeeded" {
				t.Fatal(result.Status)
			}
			if _, err := os.Stat(d.path(result, ".part")); !os.IsNotExist(err) {
				t.Fatal("leftover partial file")
			}
		})
	}
}

func TestOwnerEventStreamsSurviveWriteTimeout(t *testing.T) {
	d, err := newJobStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	closed := make(chan struct{})
	s := service{jobs: d, closed: closed}
	server := httptest.NewUnstartedServer(s.routes())
	server.Config.WriteTimeout = 25 * time.Millisecond
	server.Start()
	defer server.Close()
	owner := strings.Repeat("1", 64)
	subscribe := func(id string) *bufio.Reader {
		req, _ := http.NewRequest("GET", server.URL+"/v1/events", nil)
		req.Header.Set("X-Moss-Owner", id)
		resp, err := server.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { resp.Body.Close() })
		reader := bufio.NewReader(resp.Body)
		if line, err := reader.ReadString('\n'); err != nil || line != ": heartbeat\n" {
			t.Fatal(line, err)
		}
		return reader
	}
	a, b, other := subscribe(owner), subscribe(owner), subscribe(strings.Repeat("2", 64))
	defer close(closed)
	time.Sleep(80 * time.Millisecond)
	d.mu.Lock()
	d.items["first"] = &downloadJob{Owner: owner, Status: jobStatus{ID: "first", Revision: 1}}
	d.notify(owner)
	d.items["second"] = &downloadJob{Owner: strings.Repeat("2", 64), Status: jobStatus{ID: "second", Revision: 1}}
	d.notify(strings.Repeat("2", 64))
	d.mu.Unlock()
	for _, test := range []struct {
		reader *bufio.Reader
		id     string
	}{{a, "first"}, {b, "first"}, {other, "second"}} {
		for {
			line, err := test.reader.ReadString('\n')
			if err != nil {
				t.Fatal(err)
			}
			if strings.HasPrefix(line, "data: ") {
				var j jobStatus
				if json.Unmarshal([]byte(line[6:]), &j) != nil || j.ID != test.id {
					t.Fatal(line)
				}
				break
			}
		}
	}
}
