//go:build go1.25

package main

import (
	"golang.org/x/sys/windows"
	"os"
	"path/filepath"
	"unsafe"
)

func sessionFileIdentity(root *os.Root, name string, _ os.FileInfo) (uint64, int64, error) {
	file, err := root.Open(filepath.FromSlash(name))
	if err != nil {
		return 0, 0, err
	}
	defer file.Close()
	h := windows.Handle(file.Fd())
	var info windows.ByHandleFileInformation
	if err := windows.GetFileInformationByHandle(h, &info); err != nil {
		return 0, 0, err
	}
	var basic struct {
		Created, Accessed, Modified, Changed int64
		Attributes, Padding                  uint32
	}
	if err := windows.GetFileInformationByHandleEx(h, windows.FileBasicInfo, (*byte)(unsafe.Pointer(&basic)), uint32(unsafe.Sizeof(basic))); err != nil {
		return 0, 0, err
	}
	return uint64(info.FileIndexHigh)<<32 | uint64(info.FileIndexLow), basic.Changed, nil
}
