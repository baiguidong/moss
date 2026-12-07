package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf16"

	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/google/uuid"
	"golang.org/x/text/unicode/norm"
)

type cloudFailure struct {
	status        int
	code, message string
}

func (e *cloudFailure) Error() string             { return e.message }
func cloudErr(status int, code, msg string) error { return &cloudFailure{status, code, msg} }

type cloudFile struct {
	ID, Org, Owner, Parent, Name, Kind, Revision, Key, State string
	Size, Created, Updated                                   int64
}

const fileCols = "id,orgId,ownerUserId,parentId,name,kind,size,revision,objectKey,state,createdAt,updatedAt"

func scanFile(row interface{ Scan(...any) error }) (cloudFile, error) {
	var f cloudFile
	err := row.Scan(&f.ID, &f.Org, &f.Owner, &f.Parent, &f.Name, &f.Kind, &f.Size, &f.Revision, &f.Key, &f.State, &f.Created, &f.Updated)
	return f, err
}
func (f cloudFile) info() map[string]any {
	var parent *string
	if f.Parent != "" {
		parent = &f.Parent
	}
	return map[string]any{"id": f.ID, "parentId": parent, "name": f.Name, "kind": f.Kind, "size": f.Size, "revision": f.Revision, "createdAt": f.Created, "updatedAt": f.Updated}
}
func ownedFile(ctx context.Context, q queryer, a *accessClaims, id string, pending bool) (cloudFile, error) {
	f, err := scanFile(q.QueryRowContext(ctx, "SELECT "+fileCols+" FROM cloud_files WHERE id=? AND orgId=? AND ownerUserId=?", id, a.Organization, a.Subject))
	if errors.Is(err, sql.ErrNoRows) || err == nil && f.State != "ready" && !(pending && f.State == "pending") {
		return f, cloudErr(404, "FILE_NOT_FOUND", "File not found")
	}
	return f, err
}
func checkFolder(ctx context.Context, q queryer, a *accessClaims, id string) error {
	if id == "" {
		return nil
	}
	f, err := ownedFile(ctx, q, a, id, false)
	if err != nil {
		return err
	}
	if f.Kind != "folder" {
		return cloudErr(400, "NOT_A_FOLDER", "Parent must be a folder")
	}
	return nil
}
func cloudID(f fields, key string) (string, error) {
	if len(f[key]) == 0 || string(f[key]) == "null" {
		return "", nil
	}
	s, ok := f.str(key)
	if !ok || len(utf16.Encode([]rune(s))) > 128 {
		return "", cloudErr(400, "INVALID_INPUT", "Invalid ID")
	}
	return s, nil
}

var invalidFileName = regexp.MustCompile(`[\x00-\x1f\x7f/\\]`)

func fileName(f fields) (string, error) {
	s, _ := f.str("name")
	if strings.TrimSpace(s) == "" || len(s) > 255 || invalidFileName.MatchString(s) || s == "." || s == ".." {
		return "", cloudErr(400, "INVALID_NAME", "Invalid file name")
	}
	return norm.NFC.String(s), nil
}
func fileConflict(err error) error {
	if err != nil && (strings.Contains(err.Error(), "UNIQUE constraint") || strings.Contains(err.Error(), "Duplicate entry")) {
		return cloudErr(409, "NAME_CONFLICT", "A file with this name already exists")
	}
	return err
}
func insertCloudFile(ctx context.Context, tx *sql.Tx, f cloudFile) error {
	_, err := tx.ExecContext(ctx, "INSERT INTO cloud_files("+fileCols+") VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", f.ID, f.Org, f.Owner, f.Parent, f.Name, f.Kind, f.Size, f.Revision, f.Key, f.State, f.Created, f.Updated)
	return fileConflict(err)
}
func readCloudBody(r *http.Request, allowed ...string) (fields, error) {
	raw, err := io.ReadAll(io.LimitReader(r.Body, 16385))
	if err != nil {
		return nil, err
	}
	if len(raw) > 16384 {
		return nil, cloudErr(413, "REQUEST_TOO_LARGE", "Request body is too large")
	}
	if len(raw) == 0 {
		return fields{}, nil
	}
	if !json.Valid(raw) {
		return nil, cloudErr(400, "INVALID_JSON", "Invalid JSON")
	}
	var f fields
	if json.Unmarshal(raw, &f) != nil || f == nil {
		return nil, cloudErr(400, "INVALID_INPUT", "Unexpected request field")
	}
	for key := range f {
		if !slices.Contains(allowed, key) {
			return nil, cloudErr(400, "INVALID_INPUT", "Unexpected request field")
		}
	}
	return f, nil
}

type cloudQuota struct {
	Used     int64 `json:"usedBytes"`
	Reserved int64 `json:"reservedBytes"`
	Limit    int64 `json:"limitBytes"`
}

func (s control) cloudQuota(ctx context.Context, q queryer, a *accessClaims) (cloudQuota, error) {
	v := cloudQuota{Limit: s.c.CloudStorage.QuotaBytes}
	err := q.QueryRowContext(ctx, `SELECT (SELECT COALESCE(SUM(size),0) FROM cloud_files WHERE orgId=? AND ownerUserId=? AND state IN ('ready','deleting')),
 (SELECT COALESCE(SUM(size),0) FROM cloud_uploads WHERE orgId=? AND ownerUserId=? AND state IN ('preparing','uploading','completing','cancelling'))`, a.Organization, a.Subject, a.Organization, a.Subject).Scan(&v.Used, &v.Reserved)
	return v, err
}
func (s control) listFiles(ctx context.Context, a *accessClaims, params url.Values) (any, error) {
	parent, cursor := params.Get("parentId"), params.Get("cursor")
	if len(utf16.Encode([]rune(parent))) > 128 || len(utf16.Encode([]rune(cursor))) > 128 {
		return nil, cloudErr(400, "INVALID_INPUT", "Invalid ID")
	}
	if err := checkFolder(ctx, s.db, a, parent); err != nil {
		return nil, err
	}
	limit := 100
	if input := params.Get("limit"); input != "" {
		n, err := strconv.Atoi(input)
		if err != nil || n < 1 || n > 200 {
			return nil, cloudErr(400, "INVALID_INPUT", "Limit must be 1..200")
		}
		limit = n
	}
	rows, err := s.db.QueryContext(ctx, "SELECT "+fileCols+" FROM cloud_files WHERE orgId=? AND ownerUserId=? AND parentId=? AND state='ready' AND id>? ORDER BY id LIMIT ?", a.Organization, a.Subject, parent, cursor, limit+1)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []map[string]any{}
	var next *string
	for rows.Next() {
		f, err := scanFile(rows)
		if err != nil {
			return nil, err
		}
		if len(items) == limit {
			id := items[limit-1]["id"].(string)
			next = &id
			break
		}
		items = append(items, f.info())
	}
	return map[string]any{"files": items, "nextCursor": next}, rows.Err()
}

func (s control) changeFile(ctx context.Context, a *accessClaims, id, method string, body fields, objects *objectStore) (any, error) {
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	now := time.Now().UnixMilli()
	f := cloudFile{ID: uuid.NewString(), Org: a.Organization, Owner: a.Subject, Kind: "folder", State: "ready", Revision: uuid.NewString(), Created: now, Updated: now}
	if id != "" {
		f, err = ownedFile(ctx, tx, a, id, false)
		if err != nil {
			return nil, err
		}
	}
	if method == "DELETE" {
		n, err := countRows(ctx, tx, "SELECT COUNT(*) FROM cloud_files WHERE parentId=? AND state IN ('ready','pending')", id)
		if err != nil {
			return nil, err
		}
		if n > 0 {
			return nil, cloudErr(409, "FOLDER_NOT_EMPTY", "Folder is not empty")
		}
		if _, err := tx.ExecContext(ctx, "UPDATE cloud_files SET state='deleting',updatedAt=? WHERE id=?", now, id); err != nil {
			return nil, err
		}
		if err := tx.Commit(); err != nil {
			return nil, err
		}
		s.transfers.abortDownloads(id)
		_ = s.cleanupFile(ctx, objects, f)
		return map[string]bool{"ok": true}, nil
	}
	if _, ok := body["parentId"]; ok {
		f.Parent, err = cloudID(body, "parentId")
		if err != nil {
			return nil, err
		}
	}
	if err := checkFolder(ctx, tx, a, f.Parent); err != nil {
		return nil, err
	}
	if _, ok := body["name"]; ok || id == "" {
		f.Name, err = fileName(body)
		if err != nil {
			return nil, err
		}
	}
	if id == "" {
		err = insertCloudFile(ctx, tx, f)
	} else {
		seen := map[string]bool{f.ID: true}
		for parent := f.Parent; parent != ""; {
			if seen[parent] {
				return nil, cloudErr(409, "FOLDER_CYCLE", "Cannot move a folder into itself or its descendants")
			}
			seen[parent] = true
			ancestor, err := ownedFile(ctx, tx, a, parent, false)
			if err != nil {
				return nil, err
			}
			parent = ancestor.Parent
		}
		f.Updated = now
		_, err = tx.ExecContext(ctx, "UPDATE cloud_files SET name=?,parentId=?,updatedAt=? WHERE id=?", f.Name, f.Parent, now, id)
		err = fileConflict(err)
	}
	if err != nil {
		return nil, err
	}
	return f.info(), tx.Commit()
}
func (s control) cleanupFile(ctx context.Context, o *objectStore, f cloudFile) error {
	if f.Key != "" {
		if _, err := o.client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: o.bucket, Key: &f.Key}); err != nil {
			return err
		}
	}
	_, err := s.db.ExecContext(ctx, "UPDATE cloud_files SET state='deleted' WHERE id=? AND state='deleting'", f.ID)
	return err
}

type transfer struct {
	owner  [2]string
	cancel context.CancelFunc
}
type cloudTransfers struct {
	mu     sync.Mutex
	active map[string]transfer
	busy   map[string]bool
}

func (t *cloudTransfers) abortDownloads(id string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	for key, v := range t.active {
		if strings.HasPrefix(key, "download:"+id+":") {
			v.cancel()
		}
	}
}
func (t *cloudTransfers) exclusive(id string) (func(), error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.busy[id] {
		return nil, cloudErr(409, "UPLOAD_BUSY", "Upload has an active operation")
	}
	for key := range t.active {
		if strings.HasPrefix(key, id+":") {
			return nil, cloudErr(409, "UPLOAD_BUSY", "Upload has an active operation")
		}
	}
	if t.busy == nil {
		t.busy = map[string]bool{}
	}
	t.busy[id] = true
	return func() { t.mu.Lock(); delete(t.busy, id); t.mu.Unlock() }, nil
}
func (t *cloudTransfers) acquire(ctx context.Context, a *accessClaims, key, upload string, check func(context.Context) error) (context.Context, func(), error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.busy[upload] {
		return nil, nil, cloudErr(409, "UPLOAD_BUSY", "Upload is being changed")
	}
	owner := [2]string{a.Organization, a.Subject}
	count := 0
	for _, v := range t.active {
		if v.owner == owner {
			count++
		}
	}
	if count >= 3 || len(t.active) >= 24 {
		return nil, nil, cloudErr(429, "TRANSFER_LIMIT", "Too many concurrent transfers")
	}
	if _, ok := t.active[key]; ok {
		return nil, nil, cloudErr(409, "UPLOAD_BUSY", "Part is already in flight")
	}
	lease, cancel := context.WithTimeout(ctx, 15*time.Minute)
	if t.active == nil {
		t.active = map[string]transfer{}
	}
	t.active[key] = transfer{owner, cancel}
	go func() {
		ticker := time.NewTicker(2 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-lease.Done():
				return
			case <-ticker.C:
				if check(lease) != nil {
					cancel()
					return
				}
			}
		}
	}()
	return lease, func() { cancel(); t.mu.Lock(); delete(t.active, key); t.mu.Unlock() }, nil
}

var rangePattern = regexp.MustCompile(`^bytes=([0-9]*)-([0-9]*)$`)

func fileRange(value string, size int64) (int64, int64, error) {
	start, end := int64(0), size-1
	if value == "" {
		return start, end, nil
	}
	m := rangePattern.FindStringSubmatch(value)
	invalid := cloudErr(416, "INVALID_RANGE", "Requested range is not satisfiable")
	if m == nil || size == 0 {
		return 0, 0, invalid
	}
	if m[1] == "" {
		n, err := strconv.ParseInt(m[2], 10, 64)
		if err != nil || n <= 0 || n > 1<<53-1 {
			return 0, 0, invalid
		}
		return max(0, size-n), end, nil
	}
	start, err := strconv.ParseInt(m[1], 10, 64)
	if err != nil || start >= size {
		return 0, 0, invalid
	}
	if m[2] != "" {
		end, err = strconv.ParseInt(m[2], 10, 64)
		if err != nil || end < start || end > 1<<53-1 {
			return 0, 0, invalid
		}
	}
	return start, min(size-1, end), nil
}
func (s control) download(w http.ResponseWriter, r *http.Request, o *objectStore, a *accessClaims, f cloudFile, check func(context.Context) error) error {
	if f.Kind != "file" {
		return cloudErr(400, "NOT_A_FILE", "Cannot download a folder")
	}
	etag := "\"" + f.Revision + "\""
	for _, key := range []string{"If-Match", "If-Range"} {
		if v := r.Header.Get(key); v != "" && v != etag {
			return cloudErr(412, "REVISION_CHANGED", "File content revision changed")
		}
	}
	header := w.Header()
	header.Set("Accept-Ranges", "bytes")
	header.Set("ETag", etag)
	header.Set("Cache-Control", "private, no-store")
	requested := r.Header.Get("Range")
	if r.Method == "HEAD" {
		requested = ""
	}
	start, end, err := fileRange(requested, f.Size)
	if err != nil {
		header.Set("Content-Range", fmt.Sprintf("bytes */%d", f.Size))
		return err
	}
	length := end - start + 1
	status := 200
	var rng *string
	if requested != "" {
		v := fmt.Sprintf("bytes=%d-%d", start, end)
		rng = &v
		status = 206
	}
	var stream io.ReadCloser
	if r.Method != "HEAD" {
		ctx, release, err := s.transfers.acquire(r.Context(), a, "download:"+f.ID+":"+uuid.NewString(), "", check)
		if err != nil {
			return err
		}
		defer release()
		res, err := o.client.GetObject(ctx, &s3.GetObjectInput{Bucket: o.bucket, Key: &f.Key, Range: rng})
		if err != nil {
			return err
		}
		stream = res.Body
		defer stream.Close()
		if err := check(ctx); err != nil {
			return err
		}
	}
	header.Set("Content-Type", "application/octet-stream")
	header.Set("X-Content-Type-Options", "nosniff")
	header.Set("Content-Disposition", "attachment; filename*=UTF-8''"+strings.ReplaceAll(url.QueryEscape(f.Name), "+", "%20"))
	if rng != nil {
		header.Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, end, f.Size))
	}
	header.Set("Content-Length", strconv.FormatInt(length, 10))
	w.WriteHeader(status)
	if stream != nil {
		if n, err := io.Copy(w, stream); err != nil || n != length {
			panic(http.ErrAbortHandler)
		}
	}
	return nil
}
