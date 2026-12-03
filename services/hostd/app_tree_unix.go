//go:build darwin || linux

package main

import (
	"errors"
	"os/exec"
	"syscall"
	"time"
)

func prepareAppTree(cmd *exec.Cmd) { cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true} }
func claimAppTree(cmd *exec.Cmd) (func() bool, error) {
	pid := cmd.Process.Pid
	return func() bool {
		if errors.Is(syscall.Kill(-pid, syscall.SIGTERM), syscall.ESRCH) {
			return true
		}
		deadline := time.Now().Add(2 * time.Second)
		for time.Now().Before(deadline) {
			if errors.Is(syscall.Kill(-pid, 0), syscall.ESRCH) {
				return true
			}
			time.Sleep(25 * time.Millisecond)
		}
		syscall.Kill(-pid, syscall.SIGKILL)
		deadline = time.Now().Add(250 * time.Millisecond)
		for time.Now().Before(deadline) {
			if errors.Is(syscall.Kill(-pid, 0), syscall.ESRCH) {
				return true
			}
			time.Sleep(25 * time.Millisecond)
		}
		return false
	}, nil
}
