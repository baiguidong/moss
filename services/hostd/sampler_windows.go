package main

import (
	"errors"
	"golang.org/x/sys/windows"
	"strconv"
	"unsafe"
)

func sampleProcesses() ([]processRow, error) {
	// Read the process table in one system call, including protected processes.
	size := uint32(512 * 1024)
	for size <= 64*1024*1024 {
		buf := make([]byte, size)
		var needed uint32
		err := windows.NtQuerySystemInformation(windows.SystemProcessInformation, unsafe.Pointer(&buf[0]), size, &needed)
		if errors.Is(err, windows.STATUS_INFO_LENGTH_MISMATCH) {
			size = max(size*2, needed)
			continue
		}
		if err != nil {
			return nil, err
		}
		rows := []processRow{}
		for offset := uint32(0); uint64(offset)+uint64(unsafe.Sizeof(windows.SYSTEM_PROCESS_INFORMATION{})) <= uint64(needed); {
			p := (*windows.SYSTEM_PROCESS_INFORMATION)(unsafe.Pointer(&buf[offset]))
			if p.UniqueProcessID != 0 {
				cpu := float64(p.UserTime+p.KernelTime) / 1e7
				memory := uint64(p.WorkingSetSize)
				rows = append(rows, processRow{int(p.UniqueProcessID), int(p.InheritedFromUniqueProcessID), strconv.FormatInt(p.CreateTime, 10), p.ImageName.String(), &cpu, nil, &memory})
			}
			if p.NextEntryOffset == 0 {
				break
			}
			offset += p.NextEntryOffset
		}
		return rows, nil
	}
	return nil, errors.New("process table too large")
}
