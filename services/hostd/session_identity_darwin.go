//go:build go1.25

package main

import (
	"os"
	"syscall"
)

func sessionFileIdentity(_ *os.Root, _ string, info os.FileInfo) (uint64, int64, error) {
	stat := info.Sys().(*syscall.Stat_t)
	return stat.Ino, stat.Ctimespec.Nano(), nil
}
