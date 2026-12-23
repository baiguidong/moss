package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/service/s3"
)

func cloudJSON(w http.ResponseWriter, status int, data any) {
	raw, err := json.Marshal(data)
	if err != nil {
		panic(err)
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Length", strconv.Itoa(len(raw)))
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write(raw)
}
func (s control) cloudState(ctx context.Context) (*objectStore, string) {
	if !s.c.CloudStorage.Enabled {
		return nil, "disabled"
	}
	values, err := s.newAPI.store.Get("cloud-storage", "s3")
	if err != nil {
		return nil, "unavailable"
	}
	o := openObjects(s.c.CloudStorage, values, true)
	if o == nil {
		return nil, "unconfigured"
	}
	var target string
	err = s.db.QueryRowContext(ctx, "SELECT value FROM cloud_settings WHERE `key`='target'").Scan(&target)
	if errors.Is(err, sql.ErrNoRows) {
		insert := "INSERT OR IGNORE INTO cloud_settings (`key`,value) VALUES ('target',?)"
		if s.c.Database.Driver == "mysql" {
			insert = "INSERT INTO cloud_settings (`key`,value) VALUES ('target',?) ON DUPLICATE KEY UPDATE `key`=`key`"
		}
		if _, err = s.db.ExecContext(ctx, insert, o.identity); err != nil {
			return nil, "unavailable"
		}
		err = s.db.QueryRowContext(ctx, "SELECT value FROM cloud_settings WHERE `key`='target'").Scan(&target)
	}
	if err != nil {
		return nil, "unavailable"
	}
	if target != o.identity {
		return nil, "target_mismatch"
	}
	probe, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if _, err := o.client.HeadBucket(probe, &s3.HeadBucketInput{Bucket: o.bucket}); err != nil {
		return nil, "unavailable"
	}
	return o, "ready"
}

func cloudErrorJSON(w http.ResponseWriter, err error) {
	status, code, msg := 502, "STORAGE_UNAVAILABLE", "Cloud storage request failed"
	var cloud *cloudFailure
	var auth *apiError
	var storage interface{ HTTPStatusCode() int }
	switch {
	case errors.As(err, &cloud):
		status, code, msg = cloud.status, cloud.code, cloud.message
	case errors.As(err, &auth):
		status, msg = auth.status, auth.message
		if status == 401 {
			code = "UNAUTHENTICATED"
		} else if status == 403 {
			code = "FORBIDDEN"
		}
	case errors.As(err, &storage) && storage.HTTPStatusCode() == 507:
		status, code, msg = 507, "STORAGE_FULL", "Object storage is out of space"
	}
	cloudJSON(w, status, map[string]any{"error": map[string]string{"code": code, "message": msg}})
}

func (s control) cloudRoute(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	if err := s.cloudRequest(w, r, a); err != nil {
		cloudErrorJSON(w, err)
	}
	return nil
}
func (s control) cloudRequest(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	ctx := r.Context()
	path := strings.TrimPrefix(r.URL.Path, "/api/v1/cloud-storage")
	perm := "cloud-storage:write"
	if r.Method == "GET" || r.Method == "HEAD" {
		perm = "cloud-storage:read"
	} else if r.Method == "DELETE" && !strings.HasPrefix(path, "/uploads/") {
		perm = "cloud-storage:delete"
	}
	check := func(ctx context.Context) error {
		if time.Now().Unix() >= a.Expires {
			return problem(401, "Login is no longer valid")
		}
		return currentScope(ctx, s.db, a, perm)
	}
	if err := check(ctx); err != nil {
		return err
	}
	o, state := s.cloudState(ctx)
	if r.Method == "GET" && path == "/status" {
		cloudJSON(w, 200, map[string]any{"state": state, "version": 1})
		return nil
	}
	if state != "ready" {
		return cloudErr(503, "STORAGE_"+strings.ToUpper(state), "Cloud storage is "+state)
	}
	if err := check(ctx); err != nil {
		return err
	}
	var result any
	var err error
	status := 200
	parts := strings.Split(strings.TrimPrefix(path, "/"), "/")
	switch {
	case len(parts) == 2 && parts[0] == "app-state" && (r.Method == "GET" || r.Method == "PUT"):
		result, err = s.cloudAppState(r, a, parts[1], check)
	case path == "/uploads" && r.Method == "POST":
		f, e := readCloudBody(r, "name", "size", "parentId", "requestKey")
		if e != nil {
			return e
		}
		if err := check(ctx); err != nil {
			return err
		}
		result, err = s.startUpload(ctx, a, o, f)
	case parts[0] == "uploads" && (len(parts) == 1 || len(parts) == 2) && r.Method == "GET":
		key := r.URL.Query().Get("requestKey")
		byRequest := len(parts) == 1
		if !byRequest {
			key = parts[1]
		} else if key == "" {
			return cloudErr(400, "INVALID_INPUT", "requestKey is required")
		}
		u, e := ownedUpload(ctx, s.db, a, key, byRequest)
		if e != nil {
			return e
		}
		result, err = uploadInfo(ctx, s.db, u)
	case parts[0] == "uploads" && len(parts) == 4 && parts[2] == "parts" && r.Method == "PUT":
		result, err = s.putPart(r, a, o, parts[1], parts[3], check)
	case parts[0] == "uploads" && ((len(parts) == 3 && parts[2] == "complete" && r.Method == "POST") || (len(parts) == 2 && r.Method == "DELETE")):
		result, err = s.endUpload(ctx, a, o, parts[1], r.Method == "DELETE", check)
	case path == "/quota" && r.Method == "GET":
		result, err = s.cloudQuota(ctx, s.db, a)
	case path == "/files" && r.Method == "GET":
		result, err = s.listFiles(ctx, a, r.URL.Query())
	case path == "/folders" && r.Method == "POST":
		f, e := readCloudBody(r, "parentId", "name")
		if e != nil {
			return e
		}
		if err := check(ctx); err != nil {
			return err
		}
		status = 201
		result, err = s.changeFile(ctx, a, "", "POST", f, o)
	case parts[0] == "files" && len(parts) == 2 && (r.Method == "PATCH" || r.Method == "DELETE"):
		var f fields
		if r.Method == "PATCH" {
			f, err = readCloudBody(r, "parentId", "name")
			if err != nil {
				return err
			}
		}
		if err := check(ctx); err != nil {
			return err
		}
		result, err = s.changeFile(ctx, a, parts[1], r.Method, f, o)
	case parts[0] == "files" && len(parts) == 2 && r.Method == "GET":
		f, e := ownedFile(ctx, s.db, a, parts[1], false)
		if e != nil {
			return e
		}
		result = f.info()
	case parts[0] == "files" && len(parts) == 3 && parts[2] == "content" && (r.Method == "GET" || r.Method == "HEAD"):
		f, e := ownedFile(ctx, s.db, a, parts[1], false)
		if e != nil {
			return e
		}
		return s.download(w, r, o, a, f, func(c context.Context) error {
			if err := check(c); err != nil {
				return err
			}
			_, err := ownedFile(c, s.db, a, f.ID, false)
			return err
		})
	default:
		return cloudErr(404, "NOT_FOUND", "Unknown cloud storage route")
	}
	if err != nil {
		return err
	}
	cloudJSON(w, status, result)
	return nil
}
