package main

import (
	"errors"
	"os"
	"sort"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

// JOBOBJECT_BASIC_ACCOUNTING_INFORMATION, including the four LARGE_INTEGERs.
type jobAccounting struct {
	Times                                 [4]int64
	PageFaults, Total, Active, Terminated uint32
}

func launchShell(q shellLaunch, output, stderr *os.File) (*shellUnit, error) {
	job, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		return nil, err
	}
	claimed := false
	defer func() {
		if !claimed {
			windows.CloseHandle(job)
		}
	}()
	limits := windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION{}
	limits.BasicLimitInformation.LimitFlags = windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	if _, err = windows.SetInformationJobObject(job, windows.JobObjectExtendedLimitInformation,
		uintptr(unsafe.Pointer(&limits)), uint32(unsafe.Sizeof(limits))); err != nil {
		return nil, err
	}
	input, err := os.Open(os.DevNull)
	if err != nil {
		return nil, err
	}
	defer input.Close()
	var handles [3]windows.Handle
	for i, file := range []*os.File{input, output, stderr} {
		current := windows.CurrentProcess()
		if err = windows.DuplicateHandle(current, windows.Handle(file.Fd()), current, &handles[i],
			0, true, windows.DUPLICATE_SAME_ACCESS); err != nil {
			return nil, err
		}
		defer windows.CloseHandle(handles[i])
	}
	attrs, err := windows.NewProcThreadAttributeList(1)
	if err != nil {
		return nil, err
	}
	defer attrs.Delete()
	if err = attrs.Update(windows.PROC_THREAD_ATTRIBUTE_HANDLE_LIST, unsafe.Pointer(&handles[0]), unsafe.Sizeof(handles)); err != nil {
		return nil, err
	}
	si := windows.StartupInfoEx{
		StartupInfo: windows.StartupInfo{Cb: uint32(unsafe.Sizeof(windows.StartupInfoEx{})),
			Flags:      windows.STARTF_USESTDHANDLES | windows.STARTF_USESHOWWINDOW,
			ShowWindow: windows.SW_HIDE, StdInput: handles[0], StdOutput: handles[1], StdErr: handles[2]},
		ProcThreadAttributeList: attrs.List(),
	}
	exe, err := windows.UTF16PtrFromString(q.Binary)
	if err != nil {
		return nil, err
	}
	line, err := windows.UTF16PtrFromString(windows.ComposeCommandLine(append([]string{q.Binary}, q.Args...)))
	if err != nil {
		return nil, err
	}
	cwd, err := windows.UTF16PtrFromString(q.Cwd)
	if err != nil {
		return nil, err
	}
	env := make([]string, 0, len(q.Env))
	for k, v := range q.Env {
		env = append(env, k+"="+v)
	}
	sort.Slice(env, func(i, j int) bool { return strings.ToUpper(env[i]) < strings.ToUpper(env[j]) })
	block := []uint16{}
	for _, pair := range env {
		data, err := syscall.UTF16FromString(pair)
		if err != nil {
			return nil, err
		}
		block = append(block, data...)
	}
	block = append(block, 0, 0)
	var pi windows.ProcessInformation
	flags := uint32(windows.CREATE_SUSPENDED | windows.CREATE_NO_WINDOW | windows.CREATE_UNICODE_ENVIRONMENT | windows.EXTENDED_STARTUPINFO_PRESENT)
	if err = windows.CreateProcess(exe, line, nil, nil, true, flags, &block[0], cwd, &si.StartupInfo, &pi); err != nil {
		return nil, err
	}
	defer windows.CloseHandle(pi.Thread)
	// No user instruction can run before the job is bound. Keep the original
	// process handle until both the root and the entire job are accounted for.
	if err = windows.AssignProcessToJobObject(job, pi.Process); err == nil {
		_, err = windows.ResumeThread(pi.Thread)
	}
	if err != nil {
		windows.TerminateProcess(pi.Process, 1)
		windows.WaitForSingleObject(pi.Process, 5000)
		windows.CloseHandle(pi.Process)
		return nil, errors.New("could not bind or resume shell job")
	}
	claimed = true
	return &shellUnit{
		pid: int(pi.ProcessId), kind: "windows-job",
		wait: func() (int, string) {
			var code uint32
			if _, err := windows.WaitForSingleObject(pi.Process, windows.INFINITE); err != nil ||
				windows.GetExitCodeProcess(pi.Process, &code) != nil {
				return 1, ""
			}
			return int(code), ""
		},
		terminate: func(_ bool) error { return windows.TerminateJobObject(job, 137) },
		empty: func() (bool, error) {
			var info jobAccounting
			err := windows.QueryInformationJobObject(job, windows.JobObjectBasicAccountingInformation,
				uintptr(unsafe.Pointer(&info)), uint32(unsafe.Sizeof(info)), nil)
			return err == nil && info.Active == 0, err
		},
		close: func() {
			windows.CloseHandle(pi.Process)
			windows.CloseHandle(job)
		},
	}, nil
}
