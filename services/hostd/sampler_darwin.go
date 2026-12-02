package main

/*
#include <libproc.h>
#include <mach/mach_time.h>
#include <sys/resource.h>

static int readUsage(int pid, double *seconds, uint64_t *rss) {
	struct rusage_info_v2 usage;
	if (proc_pid_rusage(pid, RUSAGE_INFO_V2, (rusage_info_t *)&usage) != 0) return 0;
	mach_timebase_info_data_t timebase;
	mach_timebase_info(&timebase);
	*seconds = (double)(usage.ri_user_time + usage.ri_system_time) * timebase.numer / timebase.denom / 1e9;
	*rss = usage.ri_resident_size;
	return 1;
}
*/
import "C"

import (
	"golang.org/x/sys/unix"
	"strconv"
)

func sampleProcesses() ([]processRow, error) {
	procs, err := unix.SysctlKinfoProcSlice("kern.proc.all")
	if err != nil {
		return nil, err
	}
	rows := make([]processRow, 0, len(procs))
	for _, entry := range procs {
		p := &entry.Proc
		if p.P_pid <= 0 || p.P_stat == 5 {
			continue
		} // SZOMB
		row := processRow{PID: int(p.P_pid), PPID: int(entry.Eproc.Ppid), Name: unix.ByteSliceToString(p.P_comm[:]), Started: strconv.FormatInt(p.P_starttime.Nano(), 10)}
		rows = append(rows, row)
	}
	return rows, nil
}

// libproc queries are needed only for the registered processes on Darwin.
func init() { enrichCounters = readDarwinCounters }
func readDarwinCounters(row *processRow) {
	var seconds C.double
	var rss C.uint64_t
	if C.readUsage(C.int(row.PID), &seconds, &rss) != 0 {
		cpu, memory := float64(seconds), uint64(rss)
		row.CPUSeconds, row.MemoryBytes = &cpu, &memory
	}
}
