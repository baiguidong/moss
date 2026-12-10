package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"moss/server/credentials"
)

func TestSessionShareObjectLifecycle(t *testing.T) {
	ctx := context.Background()
	var mu sync.Mutex
	files := map[string][]byte{}
	failDelete := false
	puts := 0
	failPut := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		key := strings.TrimPrefix(r.URL.Path, "/shares/")
		if r.Method == "HEAD" && strings.TrimSuffix(r.URL.Path, "/") == "/shares" {
			return
		}
		if !strings.HasPrefix(key, "data/session-shares/") {
			t.Errorf("unexpected object key %q", key)
			w.WriteHeader(400)
			return
		}
		switch r.Method {
		case "PUT":
			puts++
			if puts == failPut {
				w.WriteHeader(503)
				return
			}
			files[key], _ = io.ReadAll(r.Body)
		case "GET", "HEAD":
			data, ok := files[key]
			if !ok {
				w.WriteHeader(404)
				return
			}
			w.Header().Set("Content-Length", strconv.Itoa(len(data)))
			if r.Method == "GET" {
				_, _ = w.Write(data)
			}
		case "DELETE":
			if failDelete {
				w.WriteHeader(503)
				return
			}
			delete(files, key)
			w.WriteHeader(204)
		default:
			w.WriteHeader(405)
		}
	}))
	defer server.Close()
	c := config{}
	c.Storage.RootDir = t.TempDir()
	c.Database = databaseConfig{Driver: "sqlite", Filename: filepath.Join(t.TempDir(), "server.db")}
	c.CloudStorage = cloudStorageConfig{Enabled: true, Endpoint: server.URL, Region: "us-east-1", Bucket: "shares", ForcePathStyle: true}
	db, err := openDatabase(c.Database)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := initializeSchema(ctx, db, c.Database.Driver); err != nil {
		t.Fatal(err)
	}
	if err := bootstrap(ctx, db, c); err != nil {
		t.Fatal(err)
	}
	store := credentials.Store{Root: t.TempDir(), Home: t.TempDir()}
	err = store.Update("cloud-storage", "s3", func(map[string]string) map[string]string {
		return map[string]string{"accessKeyId": "test", "secretAccessKey": "test", "verifiedTarget": credentials.StringArray(server.URL, c.CloudStorage.Region, c.CloudStorage.Bucket)}
	})
	if err != nil {
		t.Fatal(err)
	}
	s := control{db: db, c: c, newAPI: &newAPI{store: store}}
	a := &accessClaims{Scopes: []string{"sessions:list"}}
	if err := db.QueryRow("SELECT id,org_id FROM users WHERE role='admin'").Scan(&a.Subject, &a.Organization); err != nil {
		t.Fatal(err)
	}
	input := fields{"data": json.RawMessage(`{"version":1,"messages":[{"role":"user","content":"[下载](moss-attachment:1)","attachments":[{"name":"图片.png","kind":"image","dataUrl":"data:image/png;base64,aGVsbG8="},{"name":"readme.txt","kind":"file","dataUrl":"data:text/plain;base64,d29ybGQ="}]}]}`)}
	create := func(body fields) (string, string) {
		t.Helper()
		v, err := s.createSessionShare(ctx, a, body)
		if err != nil {
			t.Fatal(err)
		}
		info := v.(map[string]any)
		return info["id"].(string), info["url"].(string)
	}
	public := func(method, url string, status int) *httptest.ResponseRecorder {
		t.Helper()
		w := httptest.NewRecorder()
		s.publicShare(w, httptest.NewRequest(method, url, nil))
		if w.Code != status {
			t.Fatalf("%s: got %d, want %d: %s", method, w.Code, status, w.Body.String())
		}
		return w
	}
	id, url := create(input)
	var stored string
	if err := db.QueryRow("SELECT dataJson FROM session_shares WHERE id=?", id).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(stored, "dataUrl") || !strings.Contains(stored, "data/session-shares/"+id+"/") {
		t.Fatalf("unexpected snapshot %s", stored)
	}
	var doc sessionShareDocument
	if err := json.Unmarshal([]byte(stored), &doc); err != nil {
		t.Fatal(err)
	}
	items := doc.Messages[0].Attachments
	page := public("GET", url, 200)
	if !strings.Contains(page.Body.String(), `download="readme.txt" href="`+url+`/attachments/`+items[1].ID+`">下载</a>`) {
		t.Fatal("message download link does not resolve to its attachment")
	}
	for i, a := range items {
		link := url + "/attachments/" + a.ID
		if !strings.Contains(page.Body.String(), link) {
			t.Fatal("missing public attachment link")
		}
		if got := public("GET", link, 200).Body.String(); got != []string{"hello", "world"}[i] {
			t.Fatalf("wrong bytes %q", got)
		}
		head := public("HEAD", link, 200)
		if head.Body.Len() != 0 || head.Header().Get("Content-Length") != "5" || !strings.HasPrefix(head.Header().Get("Content-Disposition"), []string{"inline", "attachment"}[i]) {
			t.Fatal(head.Header())
		}
	}
	target, status := s.cloudState(ctx)
	if status != "ready" {
		t.Fatal(status)
	}
	if n, err := verifyStorage(ctx, c, target); err != nil || n != len(items) {
		t.Fatalf("verify stored attachments: %d, %v", n, err)
	}
	mu.Lock()
	key := items[0].ObjectKey
	previous := files[key]
	delete(files, key)
	mu.Unlock()
	if _, err := verifyStorage(ctx, c, target); err == nil {
		t.Fatal("accepted a target missing an attachment")
	}
	mu.Lock()
	files[key] = previous
	mu.Unlock()
	legacyID, other := create(fields{"data": json.RawMessage(`{"messages":[{"role":"assistant","content":"old"}]}`)})
	public("GET", other+"/attachments/"+items[0].ID, 404)
	if _, err := db.Exec("UPDATE session_shares SET dataJson=? WHERE id=?", `{"messages":[{"role":"user","attachments":[{"name":"old.png","kind":"image","dataUrl":"data:image/png;base64,AA=="}]}]}`, legacyID); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(public("GET", other, 200).Body.String(), "data:image/png;base64,AA==") {
		t.Fatal("missing legacy image")
	}
	if _, err := db.Exec("UPDATE session_shares SET expiresAt=1 WHERE id=?", id); err != nil {
		t.Fatal(err)
	}
	public("GET", url, 410)
	public("GET", url+"/attachments/"+items[0].ID, 410)
	if _, err := db.Exec("UPDATE session_shares SET expiresAt=NULL WHERE id=?", id); err != nil {
		t.Fatal(err)
	}
	revoke := func(want int) {
		t.Helper()
		r := httptest.NewRequest("DELETE", "/api/v1/session-shares/"+id, nil)
		r.SetPathValue("id", id)
		w := httptest.NewRecorder()
		if err := s.sessionShareManagement(w, r, a); err != nil || w.Code != want {
			t.Fatalf("revoke %d: %v", w.Code, err)
		}
	}
	mu.Lock()
	failDelete = true
	mu.Unlock()
	revoke(503)
	public("GET", url+"/attachments/"+items[0].ID, 410)
	mu.Lock()
	failDelete = false
	mu.Unlock()
	if _, err := db.Exec("UPDATE session_shares SET revokedAt=? WHERE id=?", time.Now().Add(-time.Hour).UnixMilli(), id); err != nil {
		t.Fatal(err)
	}
	o, state := s.cloudState(ctx)
	if state != "ready" {
		t.Fatal(state)
	}
	if err := s.cleanRevokedSessionShares(ctx, o); err != nil {
		t.Fatal(err)
	}
	revoke(200)
	mu.Lock()
	failPut = puts + 2
	mu.Unlock()
	if _, err := s.createSessionShare(ctx, a, input); err == nil {
		t.Fatal("partial upload succeeded")
	}
	mu.Lock()
	defer mu.Unlock()
	if len(files) != 0 {
		t.Fatal("objects leaked after cleanup")
	}
}

func TestShareAttachmentValidation(t *testing.T) {
	for _, a := range []sessionShareAttachment{
		{DataURL: "data:image/png;base64,invalid"},
		{DataURL: "data:image/png;base64invalid,aGk="},
		{ObjectKey: "data/file"}, {ID: "foreign"},
	} {
		a.Kind, a.Name = "image", "a.png"
		doc := sessionShareDocument{Messages: []sessionShareMessage{{Role: "user", Attachments: []sessionShareAttachment{a}}}}
		if _, err := prepareSessionShareAttachments(&doc, "share"); err == nil {
			t.Fatal("accepted invalid attachment")
		}
	}
	mimeType, data, err := decodeSessionShareDataURL("data:;base64,")
	if err != nil || mimeType != "application/octet-stream" || !bytes.Equal(data, []byte{}) {
		t.Fatal("empty attachment", err)
	}
	if (sessionShareAttachment{Kind: "image", MimeType: "text/html"}).previewImage() {
		t.Fatal("active document preview")
	}
}
