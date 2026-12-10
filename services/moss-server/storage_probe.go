package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	awscredentials "github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
	"github.com/google/uuid"
	"moss/server/credentials"
)

type cloudStorageConfig struct {
	QuotaBytes, UploadTtlMs  int64
	Enabled                  bool
	Endpoint, Region, Bucket string
	ForcePathStyle           bool
}
type objectStore struct {
	client   *s3.Client
	bucket   *string
	identity string
}

func openObjects(c cloudStorageConfig, values map[string]string, verified bool) *objectStore {
	if !c.Enabled || values["accessKeyId"] == "" || values["secretAccessKey"] == "" {
		return nil
	}
	endpoint := c.Endpoint
	if endpoint == "" {
		endpoint = "aws"
	}
	identity := credentials.StringArray(endpoint, c.Region, c.Bucket)
	if verified && identity != values["verifiedTarget"] {
		return nil
	}
	options := s3.Options{Region: c.Region, UsePathStyle: c.ForcePathStyle, Credentials: awscredentials.NewStaticCredentialsProvider(values["accessKeyId"], values["secretAccessKey"], ""), RetryMaxAttempts: 1, RequestChecksumCalculation: aws.RequestChecksumCalculationWhenRequired, ResponseChecksumValidation: aws.ResponseChecksumValidationWhenRequired, HTTPClient: &http.Client{Timeout: 15 * time.Minute}}
	if c.Endpoint != "" {
		options.BaseEndpoint = &c.Endpoint
	}
	return &objectStore{client: s3.New(options), bucket: &c.Bucket, identity: identity}
}
func (s *objectStore) probe(ctx context.Context) (err error) {
	key := aws.String("data/.probe/" + uuid.NewString())
	metadata := map[string]string{"revision": uuid.NewString()}
	if _, err := s.client.HeadBucket(ctx, &s3.HeadBucketInput{Bucket: s.bucket}); err != nil {
		return err
	}
	if _, err := s.client.PutObject(ctx, &s3.PutObjectInput{Bucket: s.bucket, Key: key, Metadata: metadata, Body: bytes.NewReader(nil)}); err != nil {
		return err
	}
	remove := func(ctx context.Context) error {
		_, err := s.client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: s.bucket, Key: key})
		return err
	}
	var upload *string
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		if upload != nil {
			_, _ = s.client.AbortMultipartUpload(cleanup, &s3.AbortMultipartUploadInput{Bucket: s.bucket, Key: key, UploadId: upload})
		}
		err = errors.Join(err, remove(cleanup))
	}()
	head, err := s.client.HeadObject(ctx, &s3.HeadObjectInput{Bucket: s.bucket, Key: key})
	if err != nil {
		return err
	}
	if head.ContentLength == nil || *head.ContentLength != 0 {
		return errors.New("Empty-object probe failed")
	}
	if err := remove(ctx); err != nil {
		return err
	}
	init, err := s.client.CreateMultipartUpload(ctx, &s3.CreateMultipartUploadInput{Bucket: s.bucket, Key: key, Metadata: metadata, ContentType: aws.String("application/octet-stream")})
	if err != nil {
		return err
	}
	upload = init.UploadId
	if aws.ToString(upload) == "" {
		return errors.New("S3 did not return an upload ID")
	}
	data := []byte("moss-s3-probe")
	if _, err = s.client.UploadPart(ctx, &s3.UploadPartInput{Bucket: s.bucket, Key: key, UploadId: upload, PartNumber: aws.Int32(1), Body: bytes.NewReader(data), ContentLength: aws.Int64(int64(len(data)))}); err != nil {
		return err
	}
	listed, err := s.client.ListParts(ctx, &s3.ListPartsInput{Bucket: s.bucket, Key: key, UploadId: upload})
	if err != nil {
		return err
	}
	if len(listed.Parts) != 1 || aws.ToInt32(listed.Parts[0].PartNumber) != 1 || aws.ToString(listed.Parts[0].ETag) == "" {
		return errors.New("Multipart probe failed")
	}
	part := listed.Parts[0]
	_, err = s.client.CompleteMultipartUpload(ctx, &s3.CompleteMultipartUploadInput{Bucket: s.bucket, Key: key, UploadId: upload, MultipartUpload: &types.CompletedMultipartUpload{Parts: []types.CompletedPart{{ETag: part.ETag, PartNumber: part.PartNumber}}}})
	if err != nil {
		return err
	}
	upload = nil
	obj, err := s.client.GetObject(ctx, &s3.GetObjectInput{Bucket: s.bucket, Key: key})
	if err != nil {
		return err
	}
	defer obj.Body.Close()
	received, err := io.ReadAll(io.LimitReader(obj.Body, int64(len(data)+1)))
	if err != nil {
		return err
	}
	if !bytes.Equal(received, data) {
		return errors.New("Multipart probe failed")
	}
	return nil
}
func verifyStorage(ctx context.Context, c config, s *objectStore) (int, error) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	release, err := acquireOwner(ctx, c.Storage.RootDir, cancel)
	if err != nil {
		return 0, err
	}
	defer release()
	db, err := openDatabase(c.Database)
	if err != nil {
		return 0, err
	}
	defer db.Close()
	var version int
	if err := db.QueryRowContext(ctx, "SELECT version FROM model_schema WHERE id=1").Scan(&version); err != nil {
		return 0, err
	}
	if version != currentSchemaVersion {
		return 0, errors.New("Database is not initialized by Moss Server")
	}
	var n int
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM cloud_uploads WHERE state IN ('preparing','uploading','completing','cancelling')").Scan(&n); err != nil {
		return 0, err
	}
	if n > 0 {
		return 0, errors.New("Finish or cancel all pending uploads before changing storage")
	}
	rows, err := db.QueryContext(ctx, "SELECT objectKey,size,revision FROM cloud_files WHERE kind='file' AND state IN ('ready','deleting')")
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	for rows.Next() {
		var key, revision string
		var size int64
		if err := rows.Scan(&key, &size, &revision); err != nil {
			return 0, err
		}
		actual, err := s.client.HeadObject(ctx, &s3.HeadObjectInput{Bucket: s.bucket, Key: &key})
		if err != nil {
			var httpErr interface{ HTTPStatusCode() int }
			if errors.As(err, &httpErr) && httpErr.HTTPStatusCode() == 404 {
				return 0, errors.New("Migration verification failed: missing or mismatched object")
			}
			return 0, err
		}
		if actual.ContentLength == nil || *actual.ContentLength != size || actual.Metadata["revision"] != revision {
			return 0, errors.New("Migration verification failed: missing or mismatched object")
		}
		n++
	}
	if err := rows.Err(); err != nil {
		return 0, err
	}
	if err := rows.Close(); err != nil {
		return 0, err
	}
	// Session attachments share the drive's storage target but live outside cloud_files.
	shares, err := db.QueryContext(ctx, "SELECT id,dataJson,revokedAt FROM session_shares WHERE dataJson<>'{}'")
	if err != nil {
		return 0, err
	}
	defer shares.Close()
	for shares.Next() {
		var row sessionShareRow
		if err := shares.Scan(&row.ID, &row.Data, &row.Revoked); err != nil {
			return 0, err
		}
		var document sessionShareDocument
		if err := json.Unmarshal([]byte(row.Data), &document); err != nil {
			return 0, err
		}
		for _, message := range document.Messages {
			for _, a := range message.Attachments {
				if !a.belongsTo(row.ID) {
					continue
				}
				if row.Revoked != nil {
					return 0, errors.New("Finish pending session share cleanup before changing storage")
				}
				head, err := s.client.HeadObject(ctx, &s3.HeadObjectInput{Bucket: s.bucket, Key: &a.ObjectKey})
				if err != nil {
					return 0, err
				}
				if head.ContentLength == nil || a.Size == nil || *head.ContentLength != *a.Size {
					return 0, errors.New("Migration verification failed: mismatched session share attachment")
				}
				n++
			}
		}
	}
	if err := shares.Err(); err != nil {
		return 0, err
	}
	if err := shares.Close(); err != nil {
		return 0, err
	}
	tx, err := beginWrite(ctx, db, c.Database.Driver)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, "DELETE FROM cloud_settings WHERE `key`='target'"); err != nil {
		return 0, err
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO cloud_settings (`key`,value) VALUES ('target',?)", s.identity); err != nil {
		return 0, err
	}
	return n, tx.Commit()
}
func storageCheck(ctx context.Context, c config, secrets credentials.Store, cmd string, out io.Writer) error {
	values, err := secrets.Get("cloud-storage", "s3")
	if err != nil {
		return err
	}
	objects := openObjects(c.CloudStorage, values, cmd == "verify-target")
	if cmd == "verify-target" {
		if objects == nil {
			return errors.New("Run probe successfully before accepting a migrated target")
		}
		n, err := verifyStorage(ctx, c, objects)
		if err != nil {
			return err
		}
		_, err = fmt.Fprintf(out, "Verified %d objects; migrated storage target accepted\n", n)
		return err
	}
	if objects == nil {
		return errors.New("Cloud storage is disabled or has no credentials")
	}
	probe, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	if err := objects.probe(probe); err != nil {
		return err
	}
	changed := false
	err = secrets.Update("cloud-storage", "s3", func(current map[string]string) map[string]string {
		if current["accessKeyId"] != values["accessKeyId"] || current["secretAccessKey"] != values["secretAccessKey"] {
			changed = true
			return current
		}
		current["verifiedTarget"] = objects.identity
		return current
	})
	if err != nil {
		return err
	}
	if changed {
		return errors.New("Storage credentials changed during probe")
	}
	_, err = fmt.Fprintln(out, "S3 write/read/delete/multipart probe passed")
	return err
}
