package main

import (
	"encoding/json"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

type processRow struct {
	PID         int      `json:"pid"`
	PPID        int      `json:"ppid"`
	Started     string   `json:"started"`
	Name        string   `json:"name"`
	CPUSeconds  *float64 `json:"cpuSeconds"`
	CPUPercent  *float64 `json:"cpuPercent"`
	MemoryBytes *uint64  `json:"memoryBytes"`
}

type snapshot struct {
	Instance     string       `json:"instanceId"`
	SampledAt    int64        `json:"sampledAt"`
	CollectionMs float64      `json:"collectionMs"`
	Processes    []processRow `json:"processes"`
}

var clearProfileCaches func(*service, http.ResponseWriter, *http.Request)

var sessionFiles func(*service, http.ResponseWriter, *http.Request)
var appCatalog func(*service, http.ResponseWriter, *http.Request)
var prepareAppPackage func(*service, http.ResponseWriter, *http.Request)
var unpackAppArchive func(*service, http.ResponseWriter, *http.Request)
var applyAppInstall func(*service, http.ResponseWriter, *http.Request)
var recoverAppInstall func(*service) error

type service struct {
	shells        *shellStore
	market        marketStore
	installMu     sync.Mutex
	runningApps   sync.Map
	cleanMu       sync.Mutex
	stallMu       sync.Mutex
	home          string
	leaseMu       sync.Mutex
	retire        chan struct{}
	handoffPath   string
	binary        os.FileInfo
	scheduleWaits int
	stageMu       sync.Mutex
	instance      string
	sample        func() ([]processRow, error)
	enrich        func(*processRow)
	mu            sync.Mutex
	hosts         map[string]*hostScope
	active        int
	lastUse       time.Time
	stopping      bool
	jobs          *jobStore
	closed        <-chan struct{}
}

func (s *service) expire(idle time.Duration) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.stopping = s.stopping || s.active == 0 && time.Since(s.lastUse) >= idle
	return s.stopping
}

func respond(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(body)
}

func (s *service) register(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("host")
	var targets struct {
		Root int   `json:"rootPid"`
		PIDs []int `json:"pids"`
	}
	if len(id) > 64 || strings.TrimSpace(id) == "" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 65536)).Decode(&targets) != nil || targets.Root <= 0 || len(targets.PIDs) > 4096 {
		respond(w, 400, map[string]string{"code": "invalid_targets"})
		return
	}
	for _, pid := range targets.PIDs {
		if pid <= 0 {
			respond(w, 400, map[string]string{"code": "invalid_targets"})
			return
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.stopping {
		respond(w, 503, map[string]string{"code": "service_stopping"})
		return
	}
	h := s.hosts[id]
	if h == nil {
		if len(s.hosts) >= 128 {
			respond(w, 503, map[string]string{"code": "host_limit"})
			return
		}
		h = &hostScope{root: targets.Root, seeds: map[int]string{}}
		s.hosts[id] = h
	}
	if h.root != targets.Root {
		respond(w, 409, map[string]string{"code": "host_conflict"})
		return
	}
	seeds := map[int]string{targets.Root: h.seeds[targets.Root]}
	for _, pid := range targets.PIDs {
		seeds[pid] = h.seeds[pid]
	}
	h.seeds = seeds
	h.renewed = time.Now()
	s.lastUse = h.renewed
	w.WriteHeader(http.StatusNoContent)
}

func (s *service) serveSnapshot(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	since := int64(0)
	if query.Has("since") {
		var err error
		since, err = strconv.ParseInt(query.Get("since"), 10, 64)
		if err != nil || since < 0 {
			respond(w, 400, map[string]string{"code": "invalid_cursor"})
			return
		}
	}
	s.mu.Lock()
	h := s.hosts[query.Get("host")]
	if h == nil {
		s.mu.Unlock()
		respond(w, 404, map[string]string{"code": "unknown_host"})
		return
	}
	if h.err != nil {
		message := h.err.Error()
		s.mu.Unlock()
		respond(w, 503, map[string]string{"code": "sampling_failed", "message": message})
		return
	}
	if len(h.frames) == 0 {
		s.mu.Unlock()
		respond(w, 503, map[string]string{"code": "sample_unavailable"})
		return
	}
	latest := h.frames[len(h.frames)-1]
	var history []snapshot
	if query.Has("since") {
		for _, frame := range h.frames[:len(h.frames)-1] {
			if frame.SampledAt > since {
				history = append(history, frame)
			}
		}
	}
	s.active++
	s.mu.Unlock()
	defer func() { s.mu.Lock(); s.active--; s.mu.Unlock() }()
	respond(w, 200, struct {
		snapshot
		History []snapshot `json:"history,omitempty"`
	}{latest, history})
}

type hostSample struct {
	SampledAt   int64    `json:"sampledAt"`
	CPUPercent  *float64 `json:"cpuPercent"`
	MemoryBytes *uint64  `json:"memoryBytes"`
}

func (s *service) heartbeat(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Enabled *bool `json:"enabled"`
		Since   int64 `json:"since"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&body) != nil || body.Enabled == nil || body.Since < 0 {
		respond(w, 400, map[string]string{"code": "invalid_targets"})
		return
	}
	s.mu.Lock()
	h := s.hosts[r.PathValue("host")]
	if h == nil {
		s.mu.Unlock()
		respond(w, 404, map[string]string{"code": "unknown_host"})
		return
	}
	rows := []hostSample{}
	if *body.Enabled {
		h.heartbeat = time.Now()
		for _, sample := range h.diagnostics {
			if sample.SampledAt > body.Since {
				rows = append(rows, sample)
			}
		}
	} else {
		h.heartbeat = time.Time{}
		h.diagnostics = nil
	}
	s.mu.Unlock()
	respond(w, 200, rows)
}
func (s *service) routes() *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /v1/apps/market-notices/state", s.marketNotices)
	for _, operation := range []string{"sync", "claim", "action", "wait"} {
		mux.HandleFunc("POST /v1/apps/market-notices/"+operation, s.marketNotices)
	}
	caps := []string{"stallRecords", "storageUsage", "appPackageChecksums", "downloadJobs", "diagnosticHeartbeat", "updateDiscovery", "updateSchedule", "updateTransfer", "updateHandoff"}
	caps = append(caps, "appMarketNotices")
	if s.shells != nil {
		caps = append(caps, "managedShells")
	}
	for _, op := range []string{"start", "list", "get", "background", "stop"} {
		mux.HandleFunc("POST /v1/shells/"+op, s.shellRoute)
	}
	if inspectProcess != nil {
		caps = append(caps, "processInspection", "appProcessLeases", "appProcessLaunch", "appLeaseRecovery")
		mux.HandleFunc("POST /v1/apps/leases/{operation}", s.appLease)
		mux.HandleFunc("POST /v1/apps/processes/run", s.runApp)
		mux.HandleFunc("POST /v1/apps/processes/restart/wait", s.waitAppRestart)
	}
	mux.HandleFunc("POST /v1/updates/schedule/next", s.waitForUpdateCheck)
	if platformStage != nil {
		caps = append(caps, "updateStage")
	}
	mux.HandleFunc("POST /v1/updates/handoff", s.updateHandoff)
	mux.HandleFunc("POST /v1/updates/identity", s.updateHandoff)
	mux.HandleFunc("POST /v1/updates/ready", s.updateHandoff)
	mux.HandleFunc("POST /v1/updates/stage", s.stageUpdate)
	mux.HandleFunc("POST /v1/updates/stage/prepared", s.stageUpdate)
	mux.HandleFunc("POST /v1/updates/verify", s.verifyUpdate)
	mux.HandleFunc("POST /v1/updates/transfer", s.transferUpdate)
	mux.HandleFunc("POST /v1/updates/check", s.updateDiscovery)
	mux.HandleFunc("POST /v1/updates/withdrawn", s.updateDiscovery)
	mux.HandleFunc("PUT /v1/diagnostics/stalls/{id}", s.stallRecords)
	mux.HandleFunc("GET /v1/diagnostics/stalls", s.stallRecords)
	mux.HandleFunc("POST /v1/diagnostics/stalls/export", s.stallBundle)
	mux.HandleFunc("GET /v1/storage/usage", s.storageUsage)
	if clearProfileCaches != nil {
		caps = append(caps, "storageCacheRemoval")
	}
	mux.HandleFunc("POST /v1/storage/caches/clear", func(w http.ResponseWriter, r *http.Request) {
		if clearProfileCaches == nil {
			respond(w, 501, map[string]string{"code": "unsupported_runtime"})
			return
		}
		clearProfileCaches(s, w, r)
	})
	if sessionFiles != nil {
		caps = append(caps, "sessionFiles")
	}
	for _, operation := range []string{"fingerprint", "remove"} {
		mux.HandleFunc("POST /v1/storage/sessions/"+operation, func(w http.ResponseWriter, r *http.Request) {
			if sessionFiles == nil {
				respond(w, 501, map[string]string{"code": "unsupported_runtime"})
				return
			}
			r.SetPathValue("operation", operation)
			sessionFiles(s, w, r)
		})
	}
	if prepareAppPackage != nil {
		caps = append(caps, "appPackageStage")
	}
	mux.HandleFunc("POST /v1/apps/packages/stage/{operation}", func(w http.ResponseWriter, r *http.Request) {
		if prepareAppPackage == nil {
			respond(w, 501, map[string]string{"code": "unsupported_runtime"})
			return
		}
		prepareAppPackage(s, w, r)
	})
	if unpackAppArchive != nil {
		caps = append(caps, "appArchive")
	}
	mux.HandleFunc("POST /v1/apps/packages/extract", func(w http.ResponseWriter, r *http.Request) {
		if unpackAppArchive == nil {
			respond(w, 501, map[string]string{"code": "unsupported_runtime"})
			return
		}
		unpackAppArchive(s, w, r)
	})
	if applyAppInstall != nil {
		caps = append(caps, "appInstallation", "appInstallationFiles")
	}
	if appCatalog != nil {
		caps = append(caps, "appCatalogSnapshot")
		mux.HandleFunc("POST /v1/apps/catalog/snapshot", func(w http.ResponseWriter, r *http.Request) {
			appCatalog(s, w, r)
		})
	}
	mux.HandleFunc("POST /v1/apps/installation", func(w http.ResponseWriter, r *http.Request) {
		if applyAppInstall == nil {
			respond(w, 501, map[string]string{"code": "unsupported_runtime"})
			return
		}
		applyAppInstall(s, w, r)
	})
	mux.HandleFunc("POST /v1/apps/packages/checksums", s.checksumAppPackage)
	mux.HandleFunc("POST /v1/processes/inspect", inspectProcesses)
	mux.HandleFunc("GET /v1/health", func(w http.ResponseWriter, _ *http.Request) {
		respond(w, 200, map[string]any{"capabilities": caps, "apiVersion": 1, "version": version, "pid": os.Getpid(), "instanceId": s.instance})
	})
	mux.HandleFunc("PUT /v1/resources/targets/{host}", s.register)
	mux.HandleFunc("PUT /v1/resources/heartbeat/{host}", s.heartbeat)
	mux.HandleFunc("GET /v1/resources/snapshot", s.serveSnapshot)
	mux.HandleFunc("POST /v1/jobs", s.submitJob)
	mux.HandleFunc("GET /v1/jobs", s.listJobs)
	mux.HandleFunc("GET /v1/jobs/{id}", s.jobByID)
	mux.HandleFunc("DELETE /v1/jobs/{id}", s.jobByID)
	mux.HandleFunc("POST /v1/jobs/{id}/cancel", s.jobByID)
	mux.HandleFunc("GET /v1/events", s.events)
	return mux
}
