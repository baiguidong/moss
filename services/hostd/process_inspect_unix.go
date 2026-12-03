//go:build darwin || linux

package main

import (
	"errors"
	"golang.org/x/sys/unix"
	"os"
)

func init() { inspectProcess = inspectUnixProcess }

func inspectUnixProcess(q processQuery) inspectedProcess {
	row := inspectedProcess{PID: q.PID, State: "unavailable"}
	// POSIX pid_t is signed. Never pass a wrapped PID to kill(2).
	if q.PID > 1<<31-1 {
		row.State = "missing"
		return row
	}
	pid := int(q.PID)
	started, command, err := readLeaseProcess(pid, q.Marker != "")
	switch {
	case err == nil:
		row.State = "alive"
		row.Started = started
		row.MarkerMatches = q.Marker != "" && hasLeaseMarker(command, q.Marker)
	case errors.Is(err, os.ErrNotExist), errors.Is(err, unix.ESRCH):
		row.State = "missing"
	default:
		return row
	}
	if q.Marker != "" {
		err := unix.Kill(-pid, 0)
		exists := !errors.Is(err, unix.ESRCH)
		row.TreeExists = &exists
	}
	return row
}
