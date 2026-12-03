package main

import (
	"os"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Match libuv's lstat allocation and hard-link accounting. Open the reparse
// point itself so a junction cannot redirect the metadata lookup.
func storageMetadata(name string, info os.FileInfo) (int64, fileKey, bool, error) {
	path, err := windows.UTF16PtrFromString(name)
	if err != nil {
		return 0, fileKey{}, false, err
	}
	h, err := windows.CreateFile(path, windows.FILE_READ_ATTRIBUTES, windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE, nil, windows.OPEN_EXISTING, windows.FILE_FLAG_BACKUP_SEMANTICS|windows.FILE_FLAG_OPEN_REPARSE_POINT, 0)
	if err != nil {
		return 0, fileKey{}, false, err
	}
	defer windows.CloseHandle(h)
	var standard struct {
		AllocationSize, EndOfFile int64
		NumberOfLinks             uint32
		DeletePending, Directory  byte
		Padding                   [2]byte
	}
	if err = windows.GetFileInformationByHandleEx(h, windows.FileStandardInfo, (*byte)(unsafe.Pointer(&standard)), uint32(unsafe.Sizeof(standard))); err != nil {
		return 0, fileKey{}, false, err
	}
	bytes := standard.AllocationSize / 512 * 512
	if !info.Mode().IsRegular() || standard.NumberOfLinks <= 1 {
		return bytes, fileKey{}, false, nil
	}
	var id windows.ByHandleFileInformation
	if err = windows.GetFileInformationByHandle(h, &id); err != nil {
		return 0, fileKey{}, false, err
	}
	return bytes, fileKey{uint64(id.VolumeSerialNumber), uint64(id.FileIndexHigh)<<32 | uint64(id.FileIndexLow)}, true, nil
}
