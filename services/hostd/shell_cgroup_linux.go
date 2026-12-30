package main

import (
	"bytes"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"

	"golang.org/x/sys/unix"
)

func init() {
	startDelegatedShell = tryShellCgroup
}

// Only use the daemon's own delegated subtree. No process enumeration and
// no writes to the host's controllers or delegation settings are required.
func tryShellCgroup(cmd *exec.Cmd) (*exec.Cmd, *shellUnit) {
	membership, err := os.ReadFile("/proc/self/cgroup")
	if err != nil {
		return cmd, nil
	}
	var parent string
	for _, line := range strings.Split(string(membership), "\n") {
		if path, ok := strings.CutPrefix(line, "0::/"); ok && !strings.Contains(path, "..") {
			parent = filepath.Join("/sys/fs/cgroup", path)
			break
		}
	}
	var info unix.Statfs_t
	if parent == "" || unix.Statfs(parent, &info) != nil || info.Type != unix.CGROUP2_SUPER_MAGIC {
		return cmd, nil
	}
	dir, err := os.MkdirTemp(parent, "moss-shell-")
	if err != nil {
		return cmd, nil
	}
	var resources []*os.File
	cleanup := func() {
		for _, f := range resources {
			f.Close()
		}
		os.Remove(dir)
	}
	started := false
	defer func() {
		if !started {
			cleanup()
		}
	}()
	group, err := os.Open(dir)
	if err != nil {
		return cmd, nil
	}
	resources = append(resources, group)
	events, err := os.Open(filepath.Join(dir, "cgroup.events"))
	if err != nil {
		return cmd, nil
	}
	resources = append(resources, events)
	kill, err := os.OpenFile(filepath.Join(dir, "cgroup.kill"), os.O_WRONLY, 0)
	if err != nil {
		return cmd, nil
	}
	resources = append(resources, kill)
	// clone3 may be blocked in containers. Start a separate Cmd so a failed
	// clone can fall back without reusing partially initialized exec state.
	candidate := exec.Command(cmd.Path, cmd.Args[1:]...)
	candidate.Dir, candidate.Env = cmd.Dir, cmd.Env
	candidate.Stdout, candidate.Stderr = cmd.Stdout, cmd.Stderr
	candidate.SysProcAttr = &syscall.SysProcAttr{Setsid: true, UseCgroupFD: true, CgroupFD: int(group.Fd())}
	if candidate.Start() != nil {
		return cmd, nil
	}
	started = true
	return candidate, &shellUnit{
		kind: "cgroup-v2",
		empty: func() (bool, error) {
			var buf [1024]byte
			n, err := events.ReadAt(buf[:], 0)
			if n == 0 {
				return false, err
			}
			for _, line := range bytes.Split(buf[:n], []byte{'\n'}) {
				switch string(line) {
				case "populated 0":
					return true, nil
				case "populated 1":
					return false, nil
				}
			}
			return false, errors.New("missing cgroup population")
		},
		terminate: func(force bool) error {
			if force {
				_, err := kill.WriteAt([]byte("1"), 0)
				return err
			}
			// Signal only the still-owned root. A descendant may already
			// have changed its group. The cgroup handle covers all survivors.
			err := candidate.Process.Signal(syscall.SIGTERM)
			if errors.Is(err, os.ErrProcessDone) {
				return nil
			}
			return err
		},
		close: cleanup,
	}
}
