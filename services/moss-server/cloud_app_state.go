package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"

	"github.com/google/uuid"
)

var stateAppID = regexp.MustCompile("^[a-z0-9][a-z0-9._-]{0,127}$")

type appStateDocument struct {
	Revision string `json:"revision"`
	Document string `json:"document"`
}

func (s control) cloudAppState(r *http.Request, a *accessClaims, app string, check func(context.Context) error) (appStateDocument, error) {
	var doc appStateDocument
	ctx := r.Context()
	if !stateAppID.MatchString(app) {
		return doc, cloudErr(400, "INVALID_INPUT", "Invalid app ID")
	}
	const where = " WHERE orgId=? AND ownerUserId=? AND appId=?"
	if r.Method == "GET" {
		err := s.db.QueryRowContext(ctx, "SELECT revision,document FROM cloud_app_state"+where, a.Organization, a.Subject, app).Scan(&doc.Revision, &doc.Document)
		if errors.Is(err, sql.ErrNoRows) {
			return appStateDocument{Document: "{}"}, nil
		}
		return doc, err
	}
	dec := json.NewDecoder(http.MaxBytesReader(nil, r.Body, 1<<20))
	dec.DisallowUnknownFields()
	if dec.Decode(&doc) != nil || dec.Decode(new(any)) != io.EOF || len(doc.Revision) > 36 || len(doc.Document) > 128<<10 || !json.Valid([]byte(doc.Document)) {
		return doc, cloudErr(400, "INVALID_INPUT", "Invalid app document or size exceeds 128 KiB")
	}
	if err := check(ctx); err != nil {
		return doc, err
	}
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return doc, err
	}
	defer tx.Rollback()
	conflict := cloudErr(409, "REVISION_CHANGED", "Read the latest app state and merge before retrying")
	next := uuid.NewString()
	if doc.Revision == "" {
		var count int
		if err = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM cloud_app_state WHERE orgId=? AND ownerUserId=?", a.Organization, a.Subject).Scan(&count); err != nil {
			return doc, err
		}
		if count >= 64 {
			return doc, cloudErr(409, "STATE_LIMIT", "App state limit reached")
		}
		var current string
		err = tx.QueryRowContext(ctx, "SELECT revision FROM cloud_app_state"+where, a.Organization, a.Subject, app).Scan(&current)
		if err == nil {
			return doc, conflict
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return doc, err
		}
		_, err = tx.ExecContext(ctx, "INSERT INTO cloud_app_state(orgId,ownerUserId,appId,revision,document) VALUES(?,?,?,?,?)", a.Organization, a.Subject, app, next, doc.Document)
		if err != nil {
			return doc, err
		}
	} else {
		res, err := tx.ExecContext(ctx, "UPDATE cloud_app_state SET revision=?, document=?"+where+" AND revision=?", next, doc.Document, a.Organization, a.Subject, app, doc.Revision)
		if err != nil {
			return doc, err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return doc, err
		}
		if n != 1 {
			return doc, conflict
		}
	}
	doc.Revision = next
	return doc, tx.Commit()
}
