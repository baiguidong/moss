package main

import (
	"context"
	"errors"
	"time"
)

type hostScope struct {
	root        int
	heartbeat   time.Time
	diagnostics []hostSample
	// Seed identities are pinned on first observation. A PID is reusable after exit.
	seeds    map[int]string
	previous map[int]trackedProcess
	sampled  time.Time
	renewed  time.Time
	frames   []snapshot
	err      error
	due      time.Time
}

type trackedProcess struct {
	started string
	seed    int
	cpu     *float64
}

func (h *hostScope) selectRows(rows []processRow, now time.Time, enrich func(*processRow)) []processRow {
	children := make(map[int][]processRow)
	byPID := make(map[int]processRow)
	for _, row := range rows {
		children[row.PPID] = append(children[row.PPID], row)
		byPID[row.PID] = row
	}
	var selected []processRow
	seen := make(map[int]trackedProcess)
	elapsed := now.Sub(h.sampled).Seconds()
	add := func(row processRow, seed int) {
		if _, exists := seen[row.PID]; exists {
			return
		}
		if enrich != nil {
			enrich(&row)
		}
		old := h.previous[row.PID]
		if old.started == row.Started && old.cpu != nil && row.CPUSeconds != nil && elapsed > 0 && elapsed <= 30 && *row.CPUSeconds >= *old.cpu {
			percent := (*row.CPUSeconds - *old.cpu) * 100 / elapsed
			row.CPUPercent = &percent
		}
		seen[row.PID] = trackedProcess{row.Started, seed, row.CPUSeconds}
		selected = append(selected, row)
	}
	for pid, bound := range h.seeds {
		if row, ok := byPID[pid]; ok && (bound == "" || bound == row.Started) {
			h.seeds[pid] = row.Started
			add(row, pid)
		}
	}
	// Keep surviving, reparented children only while their original seed is registered.
	for pid, old := range h.previous {
		if _, retained := h.seeds[old.seed]; retained {
			if row, ok := byPID[pid]; ok && row.Started == old.started {
				add(row, old.seed)
			}
		}
	}
	for i := 0; i < len(selected); i++ {
		parent := selected[i].PID
		for _, child := range children[parent] {
			add(child, seen[parent].seed)
		}
	}
	h.previous = seen
	h.sampled = now
	return selected
}

// All scopes due on this tick share one transient OS enumeration. Only the
// registered trees survive the call and enter the 15-minute in-memory history.
func (s *service) collect(now time.Time, idle time.Duration) {
	s.mu.Lock()
	var due []*hostScope
	for id, h := range s.hosts {
		if now.Sub(h.renewed) >= idle {
			delete(s.hosts, id)
			continue
		}
		// A missing opt-in heartbeat temporarily raises the sampling rate for this Host.
		gap := now.Sub(h.heartbeat)
		stalled := gap >= time.Second && gap < 30*time.Second && now.Sub(h.sampled) >= time.Second
		if stalled || !now.Before(h.due) {
			due = append(due, h)
		}
	}
	s.mu.Unlock()
	if len(due) == 0 {
		return
	}
	start := time.Now()
	rows, err := s.sample()

	s.mu.Lock()
	defer s.mu.Unlock()
	for _, h := range due {
		h.err = err
		h.due = now.Add(10 * time.Second)
		if err != nil {
			continue
		}
		selected := h.selectRows(rows, now, s.enrich)
		if !h.heartbeat.IsZero() {
			for _, row := range selected {
				if row.PID == h.root {
					h.diagnostics = append(h.diagnostics, hostSample{now.UnixMilli(), row.CPUPercent, row.MemoryBytes})
					if len(h.diagnostics) > 32 {
						h.diagnostics = h.diagnostics[1:]
					}
					break
				}
			}
		}
		if _, ok := h.previous[h.root]; !ok {
			h.err = errors.New("host process exited")
			continue
		}
		if len(h.frames) == 0 {
			h.due = now.Add(time.Second)
		}
		ts := now.UnixMilli()
		for len(h.frames) > 0 && (ts-h.frames[0].SampledAt >= int64(15*time.Minute/time.Millisecond) || h.frames[len(h.frames)-1].SampledAt >= ts || len(h.frames) >= 92) {
			h.frames[0] = snapshot{}
			h.frames = h.frames[1:]
		}
		h.frames = append(h.frames, snapshot{s.instance, ts, float64(time.Since(start).Microseconds()) / 1000, selected})
	}
}

func (s *service) startCollector(ctx context.Context, idle time.Duration) {
	t := time.NewTicker(250 * time.Millisecond)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-t.C:
			s.collect(now, idle)
		}
	}
}
