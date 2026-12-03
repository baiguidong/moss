package main

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestNSISStageTransaction(t *testing.T) {
	root := t.TempDir()
	versions := filepath.Join(root, "versions")
	if err := os.Mkdir(versions, 0700); err != nil {
		t.Fatal(err)
	}
	q := stageQuery{Installed: root, ID: strings.Repeat("a", 64), Version: "1.2.3", Asset: updateAsset{Stage: 1}}
	ctx := context.Background()
	var calls int
	layout := "wrong"
	extract := func(directory string) error {
		calls++
		marker, err := os.ReadFile(filepath.Join(directory, ".moss-stage"))
		if err != nil || string(marker) != q.ID {
			t.Fatal("missing installer reservation")
		}
		if err = os.Mkdir(filepath.Join(directory, "resources"), 0700); err != nil {
			return err
		}
		if err = os.WriteFile(filepath.Join(directory, "Moss.exe"), []byte("fixture"), 0600); err != nil {
			return err
		}
		return os.WriteFile(filepath.Join(directory, "resources", "moss-layout-version"), []byte(layout), 0600)
	}
	if _, err := stageWindows(ctx, q, false, extract); err == nil {
		t.Fatal("accepted mismatched version")
	}
	entries, err := os.ReadDir(versions)
	if err != nil || len(entries) != 0 {
		t.Fatal("failed stage not cleaned", err)
	}
	layout = q.Version
	for _, inspect := range []bool{false, false, true} {
		result, err := stageWindows(ctx, q, inspect, extract)
		if err != nil || !result.Prepared {
			t.Fatal(result, err)
		}
	}
	if calls != 2 {
		t.Fatal("installer repeated", calls)
	}
	q.Asset.Stage = 0
	var failure stageError
	if _, err := stageWindows(ctx, q, false, extract); !errors.As(err, &failure) || failure.code != "full_installer_required" {
		t.Fatal(err)
	}
}
