package main

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func TestCloudAppState(t *testing.T) {
	db, err := openDatabase(databaseConfig{Driver: "sqlite", Filename: filepath.Join(t.TempDir(), "state.db")})
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err = initializeSchema(context.Background(), db, "sqlite"); err != nil {
		t.Fatal(err)
	}
	s := control{db: db}
	s.c.Database.Driver = "sqlite"
	claims := &accessClaims{Organization: "org", Subject: "user"}
	call := func(method, app string, doc appStateDocument) (appStateDocument, error) {
		data, _ := json.Marshal(doc)
		return s.cloudAppState(httptest.NewRequest(method, "/", strings.NewReader(string(data))), claims, app, func(context.Context) error { return nil })
	}
	doc := appStateDocument{Document: "[1]"}
	first, err := call("PUT", "moss.player", doc)
	if err != nil || first.Revision == "" {
		t.Fatal(first, err)
	}
	if _, err = call("PUT", "moss.player", doc); err == nil {
		t.Fatal("duplicate create")
	}
	latest, err := call("PUT", "moss.player", first)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = call("PUT", "moss.player", first); err == nil {
		t.Fatal("stale revision")
	}
	if got, err := call("GET", "moss.player", doc); err != nil || got != latest {
		t.Fatal(got, err)
	}
	for _, test := range [][3]string{{"org", "user", "other"}, {"org", "other", "moss.player"}, {"other", "user", "moss.player"}} {
		claims.Organization, claims.Subject = test[0], test[1]
		if got, err := call("GET", test[2], doc); err != nil || got.Revision != "" {
			t.Fatal(got, err)
		}
	}
	if _, err = call("PUT", "moss.player", appStateDocument{Document: "bad"}); err == nil {
		t.Fatal("invalid JSON")
	}
}
