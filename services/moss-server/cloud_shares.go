package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"golang.org/x/crypto/scrypt"
	"moss/server/credentials"
)

var shareID = regexp.MustCompile("^[a-zA-Z0-9_-]{1,128}$")
var shareCode = regexp.MustCompile("^[a-zA-Z0-9]{4,12}$")
var shareToken = regexp.MustCompile("^[a-zA-Z0-9_-]{43}$")

type shareRow struct {
	ID, Org, Owner, File, Rev, Name, TokenHash, Secret, Request, Signature string
	Size, Created                                                          int64
	Expires, Revoked                                                       *int64
	CodeHash                                                               *string
}

const shareCols = "id,orgId,ownerUserId,fileId,revision,name,size,tokenHash,secret,codeHash,requestKey,signature,createdAt,expiresAt,revokedAt"

func scanShare(row interface{ Scan(...any) error }) (shareRow, error) {
	var v shareRow
	err := row.Scan(&v.ID, &v.Org, &v.Owner, &v.File, &v.Rev, &v.Name, &v.Size, &v.TokenHash, &v.Secret, &v.CodeHash, &v.Request, &v.Signature, &v.Created, &v.Expires, &v.Revoked)
	return v, err
}
func shareFile(ctx context.Context, q queryer, v shareRow) (cloudFile, string, error) {
	f, err := scanFile(q.QueryRowContext(ctx, "SELECT "+fileCols+" FROM cloud_files WHERE id=? AND orgId=? AND ownerUserId=?", v.File, v.Org, v.Owner))
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return f, "", err
	}
	state := "active"
	switch {
	case v.Revoked != nil:
		state = "revoked"
	case f.State != "ready" || f.Revision != v.Rev:
		state = "unavailable"
	case v.Expires != nil && *v.Expires <= time.Now().UnixMilli():
		state = "expired"
	}
	return f, state, nil
}
func (s control) shareInfo(ctx context.Context, v shareRow) (any, error) {
	f, state, err := shareFile(ctx, s.db, v)
	if err != nil {
		return nil, err
	}
	secret, err := s.newAPI.store.OpenShare(v.ID, v.Secret)
	if err != nil {
		return nil, err
	}
	path := "/s/" + secret.Token
	if base := s.c.Server.PublicURL; base != "" {
		parsed, err := url.Parse(base)
		if err != nil || parsed.User != nil || parsed.Host == "" || (parsed.Scheme != "http" && parsed.Scheme != "https") {
			return nil, cloudErr(503, "SHARE_URL_UNAVAILABLE", "Server publicUrl must be HTTP(S) without credentials")
		}
		path = parsed.Scheme + "://" + parsed.Host + path
	}
	name := v.Name
	if f.ID != "" {
		name = f.Name
	}
	return map[string]any{"id": v.ID, "fileId": v.File, "name": name, "size": v.Size, "url": path, "accessCode": secret.AccessCode, "createdAt": v.Created, "expiresAt": v.Expires, "revokedAt": v.Revoked, "state": state}, nil
}
func shareCodeHash(code, tokenHash string) (string, error) {
	key, err := scrypt.Key([]byte(code), []byte(tokenHash), 16384, 8, 1, 32)
	return hex.EncodeToString(key), err
}
func (s control) createShare(ctx context.Context, a *accessClaims, f fields) (any, error) {
	if err := currentScope(ctx, s.db, a, "cloud-storage:read"); err != nil {
		return nil, err
	}
	fileID, key := stringField(f, "fileId"), stringField(f, "requestKey")
	var expires *int64
	var code *string
	auto := len(f["accessCode"]) == 0
	if !shareID.MatchString(fileID) || !shareID.MatchString(key) || json.Unmarshal(f["expiresAt"], &expires) != nil || expires != nil && (*expires <= 0 || *expires > 1<<53-1) || !auto && (json.Unmarshal(f["accessCode"], &code) != nil || code != nil && !shareCode.MatchString(*code)) {
		return nil, cloudErr(400, "INVALID_INPUT", "Invalid share settings")
	}
	var signCode any = code
	if auto {
		signCode = "auto"
	}
	signature, err := json.Marshal([]any{fileID, expires, signCode})
	if err != nil {
		return nil, err
	}
	sig := tokenHash(string(signature))
	query := "SELECT " + shareCols + " FROM cloud_shares WHERE orgId=? AND ownerUserId=? AND requestKey=?"
	lookup := func(q queryer) (shareRow, error) {
		return scanShare(q.QueryRowContext(ctx, query, a.Organization, a.Subject, key))
	}
	conflict := cloudErr(409, "IDEMPOTENCY_CONFLICT", "Request key has different settings")
	row, err := lookup(s.db)
	if err == nil {
		if row.Signature != sig {
			return nil, conflict
		}
		return s.shareInfo(ctx, row)
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	now := time.Now().UnixMilli()
	if expires != nil && (*expires <= now || *expires > now+366*86400000) {
		return nil, cloudErr(400, "INVALID_EXPIRY", "Expiry must be in the future and within one year")
	}
	if _, state := s.cloudState(ctx); state != "ready" {
		return nil, cloudErr(503, "STORAGE_"+strings.ToUpper(state), "Cloud storage is "+state)
	}
	file, err := ownedFile(ctx, s.db, a, fileID, false)
	if err != nil {
		return nil, err
	}
	if file.Kind != "file" {
		return nil, cloudErr(400, "NOT_A_FILE", "Only files can be shared")
	}
	token := randomURL(32)
	id := uuid.NewString()
	if auto {
		n, err := rand.Int(rand.Reader, big.NewInt(900000))
		if err != nil {
			return nil, err
		}
		s := strconv.FormatInt(n.Int64()+100000, 10)
		code = &s
	}
	sealed, err := s.newAPI.store.SealShare(id, credentials.ShareSecret{Token: token, AccessCode: code})
	if err != nil {
		return nil, err
	}
	row = shareRow{ID: id, Org: a.Organization, Owner: a.Subject, File: file.ID, Rev: file.Revision, Name: file.Name, Size: file.Size, TokenHash: tokenHash(token), Request: key, Signature: sig, Secret: sealed, Created: time.Now().UnixMilli(), Expires: expires}
	if code != nil {
		hash, err := shareCodeHash(*code, row.TokenHash)
		if err != nil {
			return nil, err
		}
		row.CodeHash = &hash
	}
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	existing, err := lookup(tx)
	if err == nil {
		if existing.Signature != sig {
			return nil, conflict
		}
		row = existing
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	} else {
		if err := currentScope(ctx, tx, a, "cloud-storage:share"); err != nil {
			return nil, err
		}
		latest, err := ownedFile(ctx, tx, a, fileID, false)
		if err != nil {
			return nil, err
		}
		if latest.Revision != row.Rev {
			return nil, cloudErr(409, "REVISION_CHANGED", "File content changed")
		}
		_, err = tx.ExecContext(ctx, "INSERT INTO cloud_shares("+shareCols+") VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", row.ID, row.Org, row.Owner, row.File, row.Rev, row.Name, row.Size, row.TokenHash, row.Secret, row.CodeHash, row.Request, row.Signature, row.Created, row.Expires, nil)
		if err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return s.shareInfo(ctx, row)
}
func (s control) listShares(ctx context.Context, a *accessClaims, p url.Values) (any, error) {
	limit := 100
	if p.Has("limit") {
		n, err := strconv.Atoi(p.Get("limit"))
		if err != nil {
			n = 0
		}
		limit = n
	}
	id, cursor := p.Get("fileId"), p.Get("cursor")
	if limit < 1 || limit > 200 || p.Has("fileId") && !shareID.MatchString(id) || p.Has("cursor") && !shareID.MatchString(cursor) {
		return nil, cloudErr(400, "INVALID_INPUT", "Invalid share pagination")
	}
	args := []any{a.Organization, a.Subject}
	where := " WHERE orgId=? AND ownerUserId=?"
	if id != "" {
		where += " AND fileId=?"
		args = append(args, id)
	}
	if cursor != "" {
		var created int64
		err := s.db.QueryRowContext(ctx, "SELECT createdAt FROM cloud_shares WHERE orgId=? AND ownerUserId=? AND id=?", a.Organization, a.Subject, cursor).Scan(&created)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, cloudErr(400, "INVALID_INPUT", "Invalid share cursor")
		}
		if err != nil {
			return nil, err
		}
		where += " AND (createdAt<? OR (createdAt=? AND id<?))"
		args = append(args, created, created, cursor)
	}
	rows, err := s.db.QueryContext(ctx, "SELECT "+shareCols+" FROM cloud_shares"+where+" ORDER BY createdAt DESC,id DESC LIMIT ?", append(args, limit+1)...)
	if err != nil {
		return nil, err
	}
	list := []shareRow{}
	for rows.Next() {
		row, err := scanShare(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		list = append(list, row)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	var next *string
	if len(list) > limit {
		next = &list[limit-1].ID
		list = list[:limit]
	}
	infos := []any{}
	for _, row := range list {
		info, err := s.shareInfo(ctx, row)
		if err != nil {
			return nil, err
		}
		infos = append(infos, info)
	}
	return map[string]any{"shares": infos, "nextCursor": next}, nil
}
func (s control) shareManagement(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	ctx := r.Context()
	err := currentScope(ctx, s.db, a, "cloud-storage:share")
	var result any
	status := 200
	if err == nil {
		switch r.Method {
		case "GET":
			result, err = s.listShares(ctx, a, r.URL.Query())
		case "POST":
			var f fields
			f, err = readCloudBody(r, "fileId", "requestKey", "expiresAt", "accessCode")
			if err == nil {
				result, err = s.createShare(ctx, a, f)
			}
			status = 201
		case "DELETE":
			id := r.PathValue("id")
			if shareID.MatchString(id) {
				_, err = s.db.ExecContext(ctx, "UPDATE cloud_shares SET revokedAt=? WHERE orgId=? AND ownerUserId=? AND id=? AND revokedAt IS NULL", time.Now().UnixMilli(), a.Organization, a.Subject, id)
				if err == nil {
					var row shareRow
					row, err = scanShare(s.db.QueryRowContext(ctx, "SELECT "+shareCols+" FROM cloud_shares WHERE orgId=? AND ownerUserId=? AND id=?", a.Organization, a.Subject, id))
					if errors.Is(err, sql.ErrNoRows) {
						err = cloudErr(404, "SHARE_NOT_FOUND", "Share not found")
					} else if err == nil {
						result, err = s.shareInfo(ctx, row)
					}
				}
			} else {
				err = cloudErr(405, "METHOD_NOT_ALLOWED", "Unsupported share operation")
			}
		}
	}
	if err != nil {
		shareFailure(w, err, false)
		return nil
	}
	cloudJSON(w, status, result)
	return nil
}
