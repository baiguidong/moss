package main

import (
	"context"
	"database/sql"
	"log"
	"time"
)

// Re-read durable operations under their upload lock. A client can finish or
// cancel an upload between the scan and the worker acquiring the lock.
func (s control) reconcileUpload(ctx context.Context, o *objectStore, id string) error {
	release, err := s.transfers.exclusive(id)
	if err != nil {
		return err
	}
	defer release()
	u, err := scanUpload(s.db.QueryRowContext(ctx, "SELECT "+uploadCols+" FROM cloud_uploads WHERE id=?", id))
	if err != nil {
		return err
	}
	f, err := scanFile(s.db.QueryRowContext(ctx, "SELECT "+fileCols+" FROM cloud_files WHERE id=?", u.File))
	if err != nil {
		return err
	}
	if u.State == "completing" {
		return s.finishUpload(ctx, o, u, f, nil)
	}
	if u.State == "cancelling" || (u.State == "preparing" || u.State == "uploading") && u.Expires < time.Now().UnixMilli() {
		return s.cancelUpload(ctx, o, u, f)
	}
	return nil
}
func scanStrings(rows *sql.Rows) ([]string, error) {
	defer rows.Close()
	ids := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}
func (s control) reconcileCloud(ctx context.Context) error {
	o, state := s.cloudState(ctx)
	if state != "ready" {
		return nil
	}
	rows, err := s.db.QueryContext(ctx, "SELECT id FROM cloud_uploads WHERE state IN ('completing','cancelling') OR (expiresAt<? AND state IN ('preparing','uploading'))", time.Now().UnixMilli())
	if err != nil {
		return err
	}
	ids, err := scanStrings(rows)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		_ = s.reconcileUpload(ctx, o, id)
	}
	rows, err = s.db.QueryContext(ctx, "SELECT id FROM cloud_files WHERE state='deleting'")
	if err != nil {
		return err
	}
	ids, err = scanStrings(rows)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		f, err := scanFile(s.db.QueryRowContext(ctx, "SELECT "+fileCols+" FROM cloud_files WHERE id=? AND state='deleting'", id))
		if err == nil {
			_ = s.cleanupFile(ctx, o, f)
		}
	}
	rows, err = s.db.QueryContext(ctx, "SELECT c.uploadId,f.objectKey FROM cloud_multipart_cleanup c JOIN cloud_uploads u ON u.id=c.uploadId JOIN cloud_files f ON f.id=u.fileId WHERE c.dueAt<? LIMIT 100", time.Now().UnixMilli())
	if err != nil {
		return err
	}
	jobs := map[string]string{}
	for rows.Next() {
		var id, key string
		if err := rows.Scan(&id, &key); err != nil {
			rows.Close()
			return err
		}
		jobs[id] = key
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	for id, key := range jobs {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		ids, err := o.multipart(ctx, key)
		if err != nil {
			continue
		}
		for _, upload := range ids {
			err = o.abort(ctx, key, upload)
			if err != nil {
				break
			}
		}
		if err == nil {
			if _, err := s.db.ExecContext(ctx, "DELETE FROM cloud_multipart_cleanup WHERE uploadId=?", id); err != nil {
				return err
			}
		}
	}
	return s.cleanRevokedSessionShares(ctx, o)
}
func (s control) cloudMaintenance(ctx context.Context) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := s.reconcileCloud(ctx); err != nil && ctx.Err() == nil {
				log.Print("cloud storage cleanup: ", err)
			}
		}
	}
}
