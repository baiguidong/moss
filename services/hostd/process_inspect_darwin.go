package main

import (
	"bytes"
	"encoding/binary"
	"errors"
	"os"
	"time"

	"golang.org/x/sys/unix"
)

func readLeaseProcess(pid int, withMarker bool) (string, string, error) {
	entry, err := unix.SysctlKinfoProc("kern.proc.pid", pid)
	if err != nil {
		if unix.Kill(pid, 0) == unix.ESRCH {
			return "", "", os.ErrNotExist
		}
		return "", "", err
	}
	p := entry.Proc
	if p.P_pid != int32(pid) || p.P_stat == 5 {
		return "", "", os.ErrNotExist
	}
	// The JS lease writer uses ps lstart with LC_ALL=C and TZ=UTC.
	started := time.Unix(p.P_starttime.Unix()).UTC().Format("Mon Jan 2 15:04:05 2006")
	if !withMarker {
		return started, "", nil
	}
	raw, err := unix.SysctlRaw("kern.procargs2", pid)
	if err != nil {
		return "", "", err
	}
	// kern.procargs2 contains argc, the executable path, padding, argv, then env.
	if len(raw) < 4 {
		return "", "", errors.New("missing argc")
	}
	argc := binary.NativeEndian.Uint32(raw[:4])
	_, args, ok := bytes.Cut(raw[4:], []byte{0})
	if !ok {
		return "", "", errors.New("missing executable")
	}
	args = bytes.TrimLeft(args, "\x00")
	rest := args
	for i := uint32(0); i < argc; i++ {
		_, rest, ok = bytes.Cut(rest, []byte{0})
		if !ok {
			return "", "", errors.New("truncated argv")
		}
	}
	after, err := unix.SysctlKinfoProc("kern.proc.pid", pid)
	if err != nil {
		return "", "", err
	}
	if after.Proc.P_starttime != p.P_starttime {
		return "", "", errors.New("pid reused")
	}
	return started, string(args[:len(args)-len(rest)]), nil
}
