package main

import (
	"errors"
	"os"
	"strconv"
	"strings"
	"sync"
)

var linuxBootID = sync.OnceValues(func() (string, error) {
	raw, err := os.ReadFile("/proc/sys/kernel/random/boot_id")
	return strings.TrimSpace(string(raw)), err
})

func readLeaseProcess(pid int, withMarker bool) (string, string, error) {
	root := "/proc/" + strconv.Itoa(pid)
	// Open the pid directory once. A recycled PID cannot redirect later reads to its replacement.
	dir, err := os.Open(root)
	if err != nil {
		return "", "", err
	}
	defer dir.Close()
	root = "/proc/self/fd/" + strconv.FormatUint(uint64(dir.Fd()), 10)
	stat, err := os.ReadFile(root + "/stat")
	if err != nil {
		return "", "", err
	}
	fields := strings.Fields(string(stat[strings.LastIndexByte(string(stat), ')')+1:]))
	if len(fields) < 20 {
		return "", "", errors.New("invalid proc stat")
	}
	if fields[0] == "Z" || fields[0] == "X" {
		return "", "", os.ErrNotExist
	}
	boot, err := linuxBootID()
	if err != nil {
		return "", "", err
	}
	var command []byte
	if withMarker {
		command, err = os.ReadFile(root + "/cmdline")
	}
	return boot + ":" + fields[19], string(command), err
}
