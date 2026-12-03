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

func signalRecoveredAppGroup(pid uint32, force bool) error {
	if pid < 2 || pid > 1<<31-1 {
		return errors.New("invalid App process group")
	}
	signal := syscall.SIGTERM
	if force {
		signal = syscall.SIGKILL
	}
	err := syscall.Kill(-int(pid), signal)
	if errors.Is(err, syscall.ESRCH) {
		return nil
	}
	return err
}
