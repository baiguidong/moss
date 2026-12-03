//go:build go1.25

package main

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestCacheRemovalStaysWithinProfile(t *testing.T) {
	dir := t.TempDir()
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	outside := t.TempDir()
	keep := filepath.Join(outside, "keep")
	if err := os.WriteFile(keep, []byte("outside"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(dir, "cache"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "cache", "asset"), []byte("inside"), 0600); err != nil {
		t.Fatal(err)
	}
	result := cacheRemoval{}
	if err := removeProfileCache(root, "cache", &result); err != nil || result.DeletedBytes != 6 || len(result.Removed) != 1 {
		t.Fatal(result, err)
	}
	if err := root.MkdirAll("mcp/python/packages", 0700); err != nil {
		t.Fatal(err)
	}
	if err := root.WriteFile("mcp/python/packages/demo", []byte("nested"), 0600); err != nil {
		t.Fatal(err)
	}
	nested := cacheRemoval{}
	if err := removeProfileCache(root, filepath.Join("mcp", "python"), &nested); err != nil || nested.DeletedBytes != 6 {
		t.Fatal(nested, err)
	}
	if err := root.Remove("mcp"); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(dir, "mcp")); err != nil {
		if runtime.GOOS == "windows" {
			t.Skip("symbolic links unavailable")
		}
		t.Fatal(err)
	}
	if err := removeProfileCache(root, filepath.Join("mcp", "python"), &result); err == nil {
		t.Fatal("linked parent accepted")
	}
	if err := os.Symlink(outside, filepath.Join(dir, "cache")); err != nil {
		t.Fatal(err)
	}
	if err := removeProfileCache(root, "cache", &result); err != nil {
		t.Fatal(err)
	}
	if data, err := os.ReadFile(keep); err != nil || string(data) != "outside" {
		t.Fatal("external content changed", err)
	}
}
