package main

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/aws/signer/v4"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
	"github.com/aws/smithy-go"
	"github.com/google/uuid"
	"moss/server/credentials"
)

type uploadRow struct {
	ID, File, Org, Owner, Signature, State string
	Size, PartSize, Expires                int64
	S3                                     *string
}

const uploadCols = "id,fileId,orgId,ownerUserId,signature,state,size,partSize,expiresAt,s3Id"

func scanUpload(row interface{ Scan(...any) error }) (uploadRow, error) {
	var u uploadRow
	err := row.Scan(&u.ID, &u.File, &u.Org, &u.Owner, &u.Signature, &u.State, &u.Size, &u.PartSize, &u.Expires, &u.S3)
	return u, err
}
func ownedUpload(ctx context.Context, q queryer, a *accessClaims, id string, byRequest bool) (uploadRow, error) {
	col := "id"
	if byRequest {
		col = "requestKey"
	}
	u, err := scanUpload(q.QueryRowContext(ctx, "SELECT "+uploadCols+" FROM cloud_uploads WHERE orgId=? AND ownerUserId=? AND "+col+"=?", a.Organization, a.Subject, id))
	if errors.Is(err, sql.ErrNoRows) {
		return u, cloudErr(404, "UPLOAD_NOT_FOUND", "Upload not found")
	}
	return u, err
}

type cloudPart struct {
	Number int32  `json:"number"`
	Size   int64  `json:"size"`
	ETag   string `json:"etag"`
}

func uploadParts(ctx context.Context, q queryer, id string) ([]cloudPart, error) {
	rows, err := q.QueryContext(ctx, "SELECT number,size,etag FROM cloud_parts WHERE uploadId=? ORDER BY number", id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	parts := []cloudPart{}
	for rows.Next() {
		var p cloudPart
		if err := rows.Scan(&p.Number, &p.Size, &p.ETag); err != nil {
			return nil, err
		}
		parts = append(parts, p)
	}
	return parts, rows.Err()
}
func uploadInfo(ctx context.Context, q queryer, u uploadRow) (any, error) {
	parts, err := uploadParts(ctx, q, u.ID)
	return map[string]any{"id": u.ID, "fileId": u.File, "state": u.State, "size": u.Size, "partSize": u.PartSize, "expiresAt": u.Expires, "parts": parts}, err
}
func unsignedPayload(o *s3.Options) {
	o.APIOptions = append(o.APIOptions, v4.SwapComputePayloadSHA256ForUnsignedPayloadMiddleware)
}
func (o *objectStore) multipart(ctx context.Context, key string) ([]string, error) {
	pager := s3.NewListMultipartUploadsPaginator(o.client, &s3.ListMultipartUploadsInput{Bucket: o.bucket, Prefix: &key})
	var ids []string
	for pager.HasMorePages() {
		page, err := pager.NextPage(ctx)
		if err != nil {
			return nil, err
		}
		for _, u := range page.Uploads {
			if aws.ToString(u.Key) == key && aws.ToString(u.UploadId) != "" {
				ids = append(ids, *u.UploadId)
			}
		}
	}
	return ids, nil
}
func noUpload(err error) bool {
	var api smithy.APIError
	return errors.As(err, &api) && api.ErrorCode() == "NoSuchUpload"
}
func (o *objectStore) abort(ctx context.Context, key, id string) error {
	_, err := o.client.AbortMultipartUpload(ctx, &s3.AbortMultipartUploadInput{Bucket: o.bucket, Key: &key, UploadId: &id})
	if noUpload(err) {
		return nil
	}
	return err
}

func (s control) reserveUpload(ctx context.Context, a *accessClaims, f fields) (uploadRow, error) {
	var u uploadRow
	name, err := fileName(f)
	if err != nil {
		return u, err
	}
	parent, err := cloudID(f, "parentId")
	if err != nil {
		return u, err
	}
	size, err := strconv.ParseInt(string(f["size"]), 10, 64)
	if err != nil || size < 0 || size > 5<<40 {
		return u, cloudErr(400, "INVALID_SIZE", "Invalid size (maximum 5 TiB)")
	}
	key, err := cloudID(f, "requestKey")
	if err != nil {
		return u, err
	}
	if key == "" {
		return u, cloudErr(400, "INVALID_INPUT", "requestKey is required for idempotency")
	}
	quoted := credentials.StringArray(name, parent)
	signature := strings.TrimSuffix(quoted, "]") + "," + strconv.FormatInt(size, 10) + "]"
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return u, err
	}
	defer tx.Rollback()
	u, err = scanUpload(tx.QueryRowContext(ctx, "SELECT "+uploadCols+" FROM cloud_uploads WHERE orgId=? AND ownerUserId=? AND requestKey=?", a.Organization, a.Subject, key))
	if err == nil {
		if u.Signature != signature {
			return u, cloudErr(409, "IDEMPOTENCY_CONFLICT", "requestKey was used with different input")
		}
		return u, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return u, err
	}
	if err := checkFolder(ctx, tx, a, parent); err != nil {
		return u, err
	}
	quota, err := s.cloudQuota(ctx, tx, a)
	if err != nil {
		return u, err
	}
	if quota.Used+quota.Reserved+size > quota.Limit {
		return u, cloudErr(413, "QUOTA_EXCEEDED", "Cloud storage quota exceeded")
	}
	now := time.Now().UnixMilli()
	file := cloudFile{ID: uuid.NewString(), Owner: a.Subject, Org: a.Organization, Parent: parent, Name: name, Kind: "file", State: "pending", Size: size, Created: now, Updated: now, Revision: uuid.NewString(), Key: "data/" + url.PathEscape(a.Organization) + "/" + url.PathEscape(a.Subject) + "/" + uuid.NewString()}
	if err := insertCloudFile(ctx, tx, file); err != nil {
		return u, err
	}
	const mib = 1 << 20
	u = uploadRow{ID: uuid.NewString(), Org: a.Organization, Owner: a.Subject, File: file.ID, Signature: signature, State: "preparing", Size: size, PartSize: max(16*mib, (size+10000*mib-1)/(10000*mib)*mib), Expires: now + s.c.CloudStorage.UploadTtlMs}
	if _, err := tx.ExecContext(ctx, "INSERT INTO cloud_uploads("+uploadCols+",requestKey) VALUES(?,?,?,?,?,?,?,?,?,?,?)", u.ID, u.File, u.Org, u.Owner, u.Signature, u.State, u.Size, u.PartSize, u.Expires, nil, key); err != nil {
		return u, err
	}
	return u, tx.Commit()
}
func (s control) startUpload(ctx context.Context, a *accessClaims, o *objectStore, body fields) (any, error) {
	u, err := s.reserveUpload(ctx, a, body)
	if err != nil {
		return nil, err
	}
	if u.State == "preparing" {
		release, err := s.transfers.exclusive(u.ID)
		if err != nil {
			return nil, err
		}
		defer release()
		u, err = ownedUpload(ctx, s.db, a, u.ID, false)
		if err != nil {
			return nil, err
		}
		if u.State != "preparing" {
			return uploadInfo(ctx, s.db, u)
		}
		file, err := ownedFile(ctx, s.db, a, u.File, true)
		if err != nil {
			return nil, err
		}
		if u.Size > 0 {
			ids, err := o.multipart(ctx, file.Key)
			if err != nil {
				return nil, err
			}
			if len(ids) == 0 {
				init, err := o.client.CreateMultipartUpload(ctx, &s3.CreateMultipartUploadInput{Bucket: o.bucket, Key: &file.Key, Metadata: map[string]string{"revision": file.Revision}, ContentType: aws.String("application/octet-stream")})
				if err != nil {
					return nil, err
				}
				if aws.ToString(init.UploadId) == "" {
					return nil, errors.New("S3 did not return an upload ID")
				}
				u.S3 = init.UploadId
			} else {
				u.S3 = &ids[0]
				for _, orphan := range ids[1:] {
					if err := o.abort(ctx, file.Key, orphan); err != nil {
						return nil, err
					}
				}
			}
		}
		if _, err := s.db.ExecContext(ctx, "UPDATE cloud_uploads SET state='uploading',s3Id=? WHERE id=? AND state='preparing'", u.S3, u.ID); err != nil {
			return nil, err
		}
		u.State = "uploading"
	}
	return uploadInfo(ctx, s.db, u)
}
func (u uploadRow) uploading() error {
	if u.Expires < time.Now().UnixMilli() {
		return cloudErr(410, "UPLOAD_EXPIRED", "Upload session expired")
	}
	if u.State != "uploading" {
		return cloudErr(409, "UPLOAD_STATE", "Upload is "+u.State)
	}
	return nil
}
func (u uploadRow) partCount() int64         { return (u.Size + u.PartSize - 1) / u.PartSize }
func (u uploadRow) partLength(n int64) int64 { return min(u.PartSize, u.Size-(n-1)*u.PartSize) }

func (s control) putPart(r *http.Request, a *accessClaims, o *objectStore, id, part string, check func(context.Context) error) (any, error) {
	ctx := r.Context()
	u, err := ownedUpload(ctx, s.db, a, id, false)
	if err != nil {
		return nil, err
	}
	if err := u.uploading(); err != nil {
		return nil, err
	}
	n, err := strconv.ParseInt(part, 10, 32)
	if err != nil || n < 1 || n > u.partCount() {
		return nil, cloudErr(400, "INVALID_PART", "Invalid part number")
	}
	expected := u.partLength(n)
	if r.ContentLength >= 0 && r.ContentLength != expected {
		return nil, cloudErr(400, "PART_SIZE", "Part Content-Length does not match expected size")
	}
	lease, release, err := s.transfers.acquire(ctx, a, id+":"+strconv.FormatInt(n, 10), id, check)
	if err != nil {
		return nil, err
	}
	defer release()
	f, err := ownedFile(lease, s.db, a, u.File, true)
	if err != nil {
		return nil, err
	}
	// Supply the digest override used for non-seekable, signed streaming bodies.
	body := &io.LimitedReader{R: r.Body, N: expected}
	res, err := o.client.UploadPart(lease, &s3.UploadPartInput{Bucket: o.bucket, Key: &f.Key, UploadId: u.S3, PartNumber: aws.Int32(int32(n)), Body: body, ContentLength: &expected}, unsignedPayload)
	if err != nil {
		return nil, err
	}
	if body.N != 0 {
		return nil, cloudErr(400, "PART_SIZE", "Incomplete part")
	}
	var extra [1]byte
	if n, _ := io.ReadFull(r.Body, extra[:]); n != 0 {
		return nil, cloudErr(400, "PART_SIZE", "Part is too large")
	}
	etag := aws.ToString(res.ETag)
	if etag == "" {
		return nil, errors.New("S3 did not return a part ETag")
	}
	if err := check(lease); err != nil {
		return nil, err
	}
	sql := "INSERT OR REPLACE INTO cloud_parts(uploadId,number,size,etag) VALUES(?,?,?,?)"
	if s.c.Database.Driver == "mysql" {
		sql = "INSERT INTO cloud_parts(uploadId,number,size,etag) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE size=VALUES(size),etag=VALUES(etag)"
	}
	if _, err := s.db.ExecContext(lease, sql, id, n, expected, etag); err != nil {
		return nil, err
	}
	return cloudPart{int32(n), expected, etag}, nil
}

func (o *objectStore) parts(ctx context.Context, key string, id *string) ([]cloudPart, error) {
	pager := s3.NewListPartsPaginator(o.client, &s3.ListPartsInput{Bucket: o.bucket, Key: &key, UploadId: id})
	var all []cloudPart
	for pager.HasMorePages() {
		page, err := pager.NextPage(ctx)
		if err != nil {
			return nil, err
		}
		for _, p := range page.Parts {
			all = append(all, cloudPart{aws.ToInt32(p.PartNumber), aws.ToInt64(p.Size), aws.ToString(p.ETag)})
		}
	}
	sort.Slice(all, func(i, j int) bool { return all[i].Number < all[j].Number })
	return all, nil
}
func (o *objectStore) head(ctx context.Context, f cloudFile) (*s3.HeadObjectOutput, error) {
	info, err := o.client.HeadObject(ctx, &s3.HeadObjectInput{Bucket: o.bucket, Key: &f.Key})
	var status interface{ HTTPStatusCode() int }
	if errors.As(err, &status) && status.HTTPStatusCode() == 404 {
		return nil, nil
	}
	return info, err
}
func (s control) scheduleCleanup(ctx context.Context, tx *sql.Tx, id string) error {
	query := "INSERT OR REPLACE INTO cloud_multipart_cleanup(uploadId,dueAt) VALUES(?,?)"
	if s.c.Database.Driver == "mysql" {
		query = "INSERT INTO cloud_multipart_cleanup(uploadId,dueAt) VALUES(?,?) ON DUPLICATE KEY UPDATE dueAt=VALUES(dueAt)"
	}
	_, err := tx.ExecContext(ctx, query, id, time.Now().Add(16*time.Minute).UnixMilli())
	return err
}
func (s control) finishUpload(ctx context.Context, o *objectStore, u uploadRow, f cloudFile, check func(context.Context) error) error {
	head, err := o.head(ctx, f)
	if err != nil {
		return err
	}
	if head == nil && u.Size == 0 {
		_, err = o.client.PutObject(ctx, &s3.PutObjectInput{Bucket: o.bucket, Key: &f.Key, Metadata: map[string]string{"revision": f.Revision}, Body: bytes.NewReader(nil)})
		if err != nil {
			return err
		}
	} else if head == nil {
		actual, err := o.parts(ctx, f.Key, u.S3)
		if noUpload(err) {
			head, err = o.head(ctx, f)
			if err != nil {
				return err
			}
			if head == nil {
				if _, err := s.db.ExecContext(ctx, "UPDATE cloud_uploads SET state='cancelling' WHERE id=?", u.ID); err != nil {
					return err
				}
				return cloudErr(410, "UPLOAD_EXPIRED", "The storage upload session no longer exists")
			}
		} else if err != nil {
			return err
		} else {
			recorded, err := uploadParts(ctx, s.db, u.ID)
			if err != nil {
				return err
			}
			valid := int64(len(actual)) == u.partCount() && len(actual) == len(recorded)
			lookup := map[int32]cloudPart{}
			complete := []types.CompletedPart{}
			for i, p := range actual {
				valid = valid && p.Number == int32(i+1) && p.Size == u.partLength(int64(i+1)) && recorded[i] == p
				lookup[p.Number] = p
				complete = append(complete, types.CompletedPart{PartNumber: aws.Int32(p.Number), ETag: aws.String(p.ETag)})
			}
			if !valid {
				for _, p := range recorded {
					if match, ok := lookup[p.Number]; !ok || match != p {
						if _, err := s.db.ExecContext(ctx, "DELETE FROM cloud_parts WHERE uploadId=? AND number=?", u.ID, p.Number); err != nil {
							return err
						}
					}
				}
				if _, err := s.db.ExecContext(ctx, "UPDATE cloud_uploads SET state='uploading' WHERE id=?", u.ID); err != nil {
					return err
				}
				return cloudErr(409, "PARTS_INCOMPLETE", "Upload parts are missing or inconsistent")
			}
			if _, err := o.client.CompleteMultipartUpload(ctx, &s3.CompleteMultipartUploadInput{Bucket: o.bucket, Key: &f.Key, UploadId: u.S3, MultipartUpload: &types.CompletedMultipartUpload{Parts: complete}}); err != nil {
				return err
			}
		}
	}
	if head == nil {
		head, err = o.head(ctx, f)
		if err != nil {
			return err
		}
	}
	if head == nil || aws.ToInt64(head.ContentLength) != u.Size || head.Metadata["revision"] != f.Revision {
		if _, err := s.db.ExecContext(ctx, "UPDATE cloud_uploads SET state='cancelling' WHERE id=?", u.ID); err != nil {
			return err
		}
		return cloudErr(502, "OBJECT_MISMATCH", "Stored object does not match the upload")
	}
	if check != nil {
		if err := check(ctx); err != nil {
			return err
		}
	}
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, "UPDATE cloud_files SET state='ready',updatedAt=? WHERE id=? AND state='pending'", time.Now().UnixMilli(), f.ID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "UPDATE cloud_uploads SET state='completed' WHERE id=?", u.ID); err != nil {
		return err
	}
	if err := s.scheduleCleanup(ctx, tx, u.ID); err != nil {
		return err
	}
	return tx.Commit()
}
func (s control) cancelUpload(ctx context.Context, o *objectStore, u uploadRow, f cloudFile) error {
	if _, err := s.db.ExecContext(ctx, "UPDATE cloud_uploads SET state='cancelling' WHERE id=?", u.ID); err != nil {
		return err
	}
	ids, err := o.multipart(ctx, f.Key)
	if err != nil {
		return err
	}
	if u.S3 != nil {
		ids = append(ids, *u.S3)
	}
	for _, id := range ids {
		if err := o.abort(ctx, f.Key, id); err != nil {
			return err
		}
	}
	if _, err := o.client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: o.bucket, Key: &f.Key}); err != nil {
		return err
	}
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, "UPDATE cloud_files SET state='deleted' WHERE id=?", f.ID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "UPDATE cloud_uploads SET state='cancelled' WHERE id=?", u.ID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM cloud_parts WHERE uploadId=?", u.ID); err != nil {
		return err
	}
	if err := s.scheduleCleanup(ctx, tx, u.ID); err != nil {
		return err
	}
	return tx.Commit()
}
func (s control) endUpload(ctx context.Context, a *accessClaims, o *objectStore, id string, cancel bool, check func(context.Context) error) (any, error) {
	release, err := s.transfers.exclusive(id)
	if err != nil {
		return nil, err
	}
	defer release()
	u, err := ownedUpload(ctx, s.db, a, id, false)
	if err != nil {
		return nil, err
	}
	if cancel {
		switch u.State {
		case "completed":
			return nil, cloudErr(409, "UPLOAD_COMPLETED", "Completed uploads must be deleted as files")
		case "completing":
			return nil, cloudErr(409, "UPLOAD_BUSY", "Completion is being reconciled")
		case "cancelled":
			return map[string]bool{"ok": true}, nil
		}
	}
	f, err := ownedFile(ctx, s.db, a, u.File, true)
	if err != nil {
		return nil, err
	}
	if cancel {
		return map[string]bool{"ok": true}, s.cancelUpload(ctx, o, u, f)
	}
	if u.State != "completed" {
		if u.State != "completing" {
			if err := u.uploading(); err != nil {
				return nil, err
			}
		}
		if _, err := s.db.ExecContext(ctx, "UPDATE cloud_uploads SET state='completing' WHERE id=?", id); err != nil {
			return nil, err
		}
		if err := s.finishUpload(ctx, o, u, f, check); err != nil {
			return nil, err
		}
		f, err = ownedFile(ctx, s.db, a, u.File, false)
		if err != nil {
			return nil, err
		}
	}
	return f.info(), nil
}
