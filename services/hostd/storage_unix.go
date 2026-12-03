//go:build linux || darwin

package main

import (
	"os"
	"syscall"
)

func storageMetadata(_ string, info os.FileInfo) (int64, fileKey, bool, error) {
	stat := info.Sys().(*syscall.Stat_t)
	return stat.Blocks * 512, fileKey{uint64(stat.Dev), uint64(stat.Ino)}, info.Mode().IsRegular() && stat.Nlink > 1, nil
}
