//go:build go1.25

package main

import (
	"golang.org/x/sys/unix"
	"os"
	"path/filepath"
)

func init() {
	cloneStageFile = func(src *os.File, root *os.Root, name string) bool {
		dir, err := root.Open(filepath.Dir(name))
		if err != nil {
			return false
		}
		defer dir.Close()
		return unix.Fclonefileat(int(src.Fd()), int(dir.Fd()), filepath.Base(name), 0) == nil
	}
}
