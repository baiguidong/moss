//go:build darwin || linux

package main

import (
	"errors"
	"os"
	"os/exec"
	"syscall"
)

var startDelegatedShell func(*exec.Cmd) (*exec.Cmd, *shellUnit)

func launchShell(q shellLaunch, output, stderr *os.File) (*shellUnit, error) {
	cmd := exec.Command(q.Binary, q.Args...)
	cmd.Dir, cmd.Stdout, cmd.Stderr = q.Cwd, output, stderr
	cmd.Env = make([]string, 0, len(q.Env))
	for k, v := range q.Env {
		cmd.Env = append(cmd.Env, k+"="+v)
	}
	// The root is a new session leader. Even if it exits first, the group
	// remains a valid target until its last member exits.
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	var unit *shellUnit
	if startDelegatedShell != nil {
		cmd, unit = startDelegatedShell(cmd)
	}
	if unit == nil {
		if err := cmd.Start(); err != nil {
			return nil, err
		}
		unit = processGroup(cmd.Process.Pid)
	}
	unit.pid = cmd.Process.Pid
	unit.wait = func() (int, string) {
		_ = cmd.Wait()
		if cmd.ProcessState == nil {
			return 1, ""
		}
		if status, ok := cmd.ProcessState.Sys().(syscall.WaitStatus); ok && status.Signaled() {
			return 128 + int(status.Signal()), status.Signal().String()
		}
		return cmd.ProcessState.ExitCode(), ""
	}
	return unit, nil
}

func processGroup(pid int) *shellUnit {
	return &shellUnit{
		pid: pid, kind: "process-group",
		empty: func() (bool, error) {
			err := syscall.Kill(-pid, 0)
			if errors.Is(err, syscall.ESRCH) {
				return true, nil
			}
			return false, err
		},
		terminate: func(force bool) error {
			signal := syscall.SIGTERM
			if force {
				signal = syscall.SIGKILL
			}
			err := syscall.Kill(-pid, signal)
			if errors.Is(err, syscall.ESRCH) {
				return nil
			}
			return err
		},
		close: func() {},
	}
}
