package main

import (
	"encoding/binary"
	"errors"
	"os"
	"strconv"
	"strings"
	"sync"
)

// AT_CLKTCK in the native ELF auxiliary vector is the kernel's USER_HZ.
var clockTicks = sync.OnceValues(func() (float64, error) {
	data, err := os.ReadFile("/proc/self/auxv")
	if err != nil {
		return 0, err
	}
	word := strconv.IntSize / 8
	read := func(b []byte) uint64 {
		if word == 8 {
			return binary.NativeEndian.Uint64(b)
		}
		return uint64(binary.NativeEndian.Uint32(b))
	}
	for len(data) >= 2*word {
		if read(data) == 17 && read(data[word:]) > 0 {
			return float64(read(data[word:])), nil
		}
		data = data[2*word:]
	}
	return 0, errors.New("missing AT_CLKTCK")
})

func sampleProcesses() ([]processRow, error) {
	ticks, err := clockTicks()
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir("/proc")
	if err != nil {
		return nil, err
	}
	rows := make([]processRow, 0, len(entries))
	for _, entry := range entries {
		pid, err := strconv.Atoi(entry.Name())
		if err != nil {
			continue
		}
		b, err := os.ReadFile("/proc/" + entry.Name() + "/stat")
		if err != nil {
			continue
		} // Permission changes and process exits are normal during a scan.
		stat := string(b)
		open, close := strings.IndexByte(stat, '('), strings.LastIndexByte(stat, ')')
		if open < 0 || close <= open {
			continue
		}
		f := strings.Fields(stat[close+1:])
		if len(f) < 22 || f[0] == "Z" || f[0] == "X" {
			continue
		}
		ppid, err := strconv.Atoi(f[1])
		if err != nil {
			continue
		}
		row := processRow{PID: pid, PPID: ppid, Started: f[19], Name: stat[open+1 : close]}
		user, e1 := strconv.ParseUint(f[11], 10, 64)
		kernel, e2 := strconv.ParseUint(f[12], 10, 64)
		if e1 == nil && e2 == nil {
			cpu := float64(user+kernel) / ticks
			row.CPUSeconds = &cpu
		}
		if pages, err := strconv.ParseUint(f[21], 10, 64); err == nil {
			mem := pages * uint64(os.Getpagesize())
			row.MemoryBytes = &mem
		}
		rows = append(rows, row)
	}
	return rows, nil
}
