package main

import (
	"errors"
	"unicode/utf16"
	"unsafe"

	"golang.org/x/sys/windows"
)

func init() { inspectProcess = inspectWindowsProcess }

func inspectWindowsProcess(q processQuery) inspectedProcess {
	row := inspectedProcess{PID: q.PID, State: "unavailable"}
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION|windows.SYNCHRONIZE, false, q.PID)
	if errors.Is(err, windows.ERROR_INVALID_PARAMETER) {
		row.State = "missing"
	}
	if err != nil {
		return row
	}
	defer windows.CloseHandle(h)
	wait, err := windows.WaitForSingleObject(h, 0)
	if err != nil {
		return row
	}
	if wait == windows.WAIT_OBJECT_0 {
		row.State = "missing"
		return row
	}
	var created, exited, kernel, user windows.Filetime
	if windows.GetProcessTimes(h, &created, &exited, &kernel, &user) != nil {
		return row
	}
	if q.Marker != "" {
		command, ok := processCommandLine(h)
		if !ok {
			return row
		}
		row.MarkerMatches = hasLeaseMarker(command, q.Marker)
	}
	row.Started = cimStarted(uint64(created.HighDateTime)<<32 | uint64(created.LowDateTime))
	row.State = "alive"
	return row
}

func processCommandLine(h windows.Handle) (string, bool) {
	var needed uint32
	windows.NtQueryInformationProcess(h, windows.ProcessCommandLineInformation, nil, 0, &needed)
	header := unsafe.Sizeof(windows.NTUnicodeString{})
	if uintptr(needed) < header || needed > 128*1024 {
		return "", false
	}
	buf := make([]byte, needed)
	base := unsafe.Pointer(&buf[0])
	if windows.NtQueryInformationProcess(h, windows.ProcessCommandLineInformation, base, needed, &needed) != nil {
		return "", false
	}
	value := (*windows.NTUnicodeString)(base)
	offset := uintptr(unsafe.Pointer(value.Buffer)) - uintptr(base)
	if offset < header || offset > uintptr(len(buf)) || uintptr(value.Length) > uintptr(len(buf))-offset || value.Length%2 != 0 {
		return "", false
	}
	return string(utf16.Decode(unsafe.Slice(value.Buffer, int(value.Length)/2))), true
}
