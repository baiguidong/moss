package main

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

type snapshotService struct {
	u          *workerRuntime
	root       string
	mu         sync.Mutex
	preflights map[string]record
	jobs       sync.WaitGroup
}

func newSnapshots(u *workerRuntime) (*snapshotService, error) {
	root := envString("MOSS_CLOUD_SNAPSHOTS", filepath.Join(stateRoot(), "snapshots"))
	if err := os.MkdirAll(root, 0700); err != nil {
		return nil, err
	}
	return &snapshotService{u: u, root: root, preflights: map[string]record{}}, nil
}
func (s *snapshotService) store() *runtimeStore { return s.u.computers.store }
func (s *snapshotService) list(id string) ([]record, error) {
	return s.store().records("SELECT data FROM snapshots WHERE environment=? ORDER BY rowid DESC", id)
}
func (s *snapshotService) get(id, snapshot string) (record, error) {
	return oneRecord(s.store().db, "SELECT data FROM snapshots WHERE environment=? AND id=?", id, snapshot)
}
func publicOperation(op record) any {
	if op == nil {
		return nil
	}
	return op.selectFields("id", "environmentId", "input", "snapshotId", "protectionId", "status", "phase", "createdAt", "updatedAt", "transferredBytes", "error", "cleanupError", "resumeError")
}
func (s *snapshotService) policy(ctx context.Context, access string) (record, string) {
	p := record{"maxSnapshotsPerEnvironment": int64(5), "maxBytesPerEnvironment": int64(20) << 30}
	var data record
	if s.u.ask(ctx, "GET", "/api/v1/webui/snapshot-policy", access, nil, &data) != nil {
		return p, "default"
	}
	source := "default"
	for key := range p {
		if n := data.num(key); n > 0 {
			p[key] = n
			source = "server"
		}
	}
	return p, source
}
func sameJSON(a, b any) bool {
	x, _ := json.Marshal(a)
	y, _ := json.Marshal(b)
	return string(x) == string(y)
}
func snapshotInput(raw record) (record, error) {
	action := raw.str("action")
	if action == "" {
		action = "create"
	}
	if action != "create" && action != "delete" && action != "restore" {
		return nil, errors.New("无效的快照操作")
	}
	var id any
	if action != "create" {
		id = raw.str("snapshotId")
		if _, err := uuid.Parse(raw.str("snapshotId")); err != nil {
			return nil, errors.New("无效的快照 ID")
		}
	}
	if v, ok := raw["includesDataVolume"]; ok {
		if _, ok = v.(bool); !ok {
			return nil, errors.New("数据卷选项必须为布尔值")
		}
	}
	trim := func(v string, n int) string {
		r := []rune(strings.TrimSpace(v))
		if len(r) > n {
			r = r[:n]
		}
		return string(r)
	}
	return record{
		"action":             action,
		"snapshotId":         id,
		"includesDataVolume": raw.flag("includesDataVolume"),
		"name":               trim(raw.str("name"), 100),
		"notes":              trim(raw.str("notes"), 1000),
	}, nil
}
func inventory(rows []record) (int64, string) {
	var total int64
	h := sha256.New()
	for _, r := range rows {
		total += r.num("bytes")
		fmt.Fprintf(h, "%s/%d\n", r.str("id"), r.num("bytes"))
	}
	return total, fmt.Sprintf("%x", h.Sum(nil))
}
func (s *snapshotService) handle(w http.ResponseWriter, r *http.Request, session *cloudSession, row record) error {
	path := strings.TrimPrefix(r.URL.Path, "/api/cloud/")
	id := session.env
	if r.Method == "GET" {
		switch {
		case path == "environment":
			list, err := s.list(id)
			if err != nil {
				return err
			}
			n, _ := inventory(list)
			policy, source := s.policy(r.Context(), session.access)
			op, err := oneRecord(s.store().db, "SELECT data FROM operations WHERE environment=? ORDER BY rowid DESC LIMIT 1", id)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return err
			}
			data := row.selectFields("id", "state", "version", "error")
			data["generation"] = row.num("generation")
			data["automationsPaused"] = row.flag("automationsPaused")
			data["policy"] = policy
			data["source"] = source
			data["capabilities"] = record{"snapshots": true}
			data["usage"] = record{"count": len(list), "bytes": n}
			data["operation"] = publicOperation(op)
			return jsonReply(w, 200, data)
		case path == "snapshots":
			list, err := s.list(id)
			if err != nil {
				return err
			}
			for _, v := range list {
				delete(v, "files")
				delete(v, "imageId")
			}
			return jsonReply(w, 200, list)
		case strings.HasPrefix(path, "operations/"):
			op, err := oneRecord(s.store().db, "SELECT data FROM operations WHERE environment=? AND id=?", id, strings.TrimPrefix(path, "operations/"))
			if err != nil {
				return err
			}
			return jsonReply(w, 200, publicOperation(op))
		}
	}
	defer s.u.computers.lock(id)()
	row, err := s.store().get(id)
	if err != nil {
		return err
	}
	if r.Header.Get("X-Moss-Generation") != strconv.FormatInt(row.num("generation"), 10) {
		return jsonReply(w, 409, record{"code": "ENVIRONMENT_CHANGED", "error": "环境已恢复，请刷新后继续"})
	}
	if path == "operations/retry" && r.Method == "POST" {
		op, err := oneRecord(s.store().db, "SELECT data FROM operations WHERE environment=? AND id=?", id, row.str("operation"))
		if err != nil {
			return err
		}
		if op.str("status") != "attention" {
			return errors.New("任务仍在进行")
		}
		s.run(op, true)
		return jsonReply(w, 200, publicOperation(op))
	}
	if path == "automations/resume" && r.Method == "POST" {
		if row.str("operation") != "" {
			return errors.New("请先完成环境恢复")
		}
		if _, err = s.u.computers.control(r.Context(), row, "resume-automations", record{}); err != nil {
			return err
		}
		if _, err = s.store().patch(id, record{"automationsPaused": false}); err != nil {
			return err
		}
		return jsonReply(w, 200, record{"ok": true})
	}
	var raw record
	if err = inputJSON(w, r, &raw); err != nil {
		return err
	}
	if path == "snapshots/preflight" && r.Method == "POST" {
		input, err := snapshotInput(raw)
		if err != nil {
			return err
		}
		pre, err := s.preflight(r.Context(), row, input, session.access)
		if err != nil {
			return err
		}
		return jsonReply(w, 200, pre)
	}
	parts := strings.Split(path, "/")
	switch {
	case path == "snapshots" && r.Method == "POST":
		raw["action"] = "create"
		raw["snapshotId"] = nil
	case len(parts) == 2 && parts[0] == "snapshots" && r.Method == "DELETE":
		raw["action"] = "delete"
		raw["snapshotId"] = parts[1]
	case len(parts) == 3 && parts[0] == "snapshots" && parts[2] == "restore" && r.Method == "POST":
		raw["action"] = "restore"
		raw["snapshotId"] = parts[1]
	default:
		return &httpFailure{404, "Unknown management operation"}
	}
	op, err := s.submit(r.Context(), row, raw, session.access)
	if err != nil {
		return err
	}
	return jsonReply(w, 202, publicOperation(op))
}
func (s *snapshotService) preflight(ctx context.Context, row, input record, access string) (record, error) {
	c := s.u.computers
	id := row.str("id")
	if row.str("operation") != "" || row.obj("upgrade") != nil {
		return nil, errors.New("环境已有维护任务")
	}
	action := input.str("action")
	var snap record
	var err error
	if action != "create" {
		snap, err = s.get(id, input.str("snapshotId"))
		if err != nil {
			return nil, err
		}
		input["includesDataVolume"] = snap.flag("includesDataVolume")
	}
	policy, source := s.policy(ctx, access)
	list, err := s.list(id)
	if err != nil {
		return nil, err
	}
	used, inventoryID := inventory(list)
	pre := record{
		"token":          token(),
		"environmentId":  id,
		"input":          input,
		"generation":     row.num("generation"),
		"expiresAt":      time.Now().Add(5 * time.Minute).UnixMilli(),
		"source":         source,
		"policy":         policy,
		"inventory":      inventoryID,
		"availableBytes": policy.num("maxBytesPerEnvironment") - used,
		"estimatedBytes": int64(0),
		"impact":         "删除快照归档，当前环境继续运行。",
	}
	if action != "delete" {
		info, err := c.inspect(ctx, row)
		missing := engineStatus(err, 404)
		if err != nil && !(action == "restore" && missing) {
			return nil, err
		}
		var volume string
		if !missing || !input.flag("includesDataVolume") {
			volume, err = s.home(ctx, row, info)
			if err != nil && !(engineStatus(err, 404) && action == "restore" && input.flag("includesDataVolume")) {
				return nil, err
			}
		}
		hostDown := false
		if info.State.Running {
			status, err := c.control(ctx, row, "status", nil)
			if err != nil {
				var h *httpFailure
				if action != "restore" || !input.flag("includesDataVolume") || errors.As(err, &h) && h.status < 500 {
					return nil, err
				}
				hostDown = true
			} else if blocked(status) {
				return nil, errors.New("云电脑正在工作或不支持快照")
			}
		}
		protect := action == "restore" && !missing && !hostDown && volume != ""
		pre["protection"] = protect
		pre["hostUnavailable"] = hostDown
		pre["homeVolume"] = volume
		pre["originalId"] = info.ID
		pre["originalRunning"] = info.State.Running
		var estimate int64
		if action == "create" || protect {
			if int64(len(list)) >= policy.num("maxSnapshotsPerEnvironment") {
				return nil, errors.New("快照数量已达上限")
			}
			sized, err := c.engine.container(ctx, info.ID, true)
			if err != nil {
				return nil, err
			}
			im, err := c.engine.image(ctx, info.Image)
			if err != nil {
				return nil, err
			}
			estimate = max(im.Size, sized.SizeRootFs) + sized.SizeRw + 32<<20
		}
		size, free, err := s.diskUsage(ctx, row, volume, input.flag("includesDataVolume") && volume != "")
		if err != nil {
			return nil, err
		}
		if (action == "create" || protect) && input.flag("includesDataVolume") {
			estimate += size + 16<<20
		}
		if estimate > pre.num("availableBytes") || free < 2*estimate+snap.num("bytes")+128<<20 {
			return nil, errors.New("快照配额或 Docker 磁盘空间不足")
		}
		if free, err = freeDisk(s.root); err != nil || free < estimate+64<<20 {
			return nil, errors.New("快照存储空间不足")
		}
		pre["estimatedBytes"] = estimate
		pre["impact"] = "云电脑会短暂停止。此次操作仅包含容器文件系统。"
		if input.flag("includesDataVolume") {
			pre["impact"] = "云电脑会短暂停止。此次操作包含容器文件系统和 HOME 数据卷。"
		}
		if action == "restore" {
			if err = s.verify(snap); err != nil {
				return nil, err
			}
			impact := "恢复后自动任务暂停。"
			if protect {
				impact += "将创建恢复前保护快照。"
			}
			if hostDown {
				impact += "原环境无响应，恢复可能中断任务，原容器与原卷将保留。"
			}
			pre["impact"] = pre.str("impact") + impact
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for k, p := range s.preflights {
		if p.num("expiresAt") < time.Now().UnixMilli() {
			delete(s.preflights, k)
		}
	}
	if len(s.preflights) >= 500 {
		return nil, errors.New("待确认的预检过多")
	}
	s.preflights[pre.str("token")] = pre
	return pre, nil
}
func blocked(status record) bool {
	b, _ := status["blockers"].([]any)
	return status.num("snapshotProtocol") != 1 || len(b) > 0
}

var requestID = regexp.MustCompile("^[A-Za-z0-9_-]{16,100}$")

func (s *snapshotService) submit(ctx context.Context, row, raw record, access string) (record, error) {
	key := raw.str("requestId")
	if !requestID.MatchString(key) {
		return nil, errors.New("缺少有效幂等请求 ID")
	}
	input, err := snapshotInput(raw)
	if err != nil {
		return nil, err
	}
	id := row.str("id")
	old, err := oneRecord(s.store().db, "SELECT data FROM operations WHERE environment=? AND request_key=?", id, key)
	if err == nil {
		if input.str("snapshotId") != "" {
			input["includesDataVolume"] = old.obj("input").flag("includesDataVolume")
		}
		if !sameJSON(input, old.obj("input")) {
			return nil, errors.New("重复请求的内容不同")
		}
		return old, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if input.str("snapshotId") != "" {
		snap, err := s.get(id, input.str("snapshotId"))
		if err != nil {
			return nil, err
		}
		input["includesDataVolume"] = snap.flag("includesDataVolume")
	}
	s.mu.Lock()
	pre := s.preflights[raw.str("preflightToken")]
	s.mu.Unlock()
	if pre == nil || pre.str("environmentId") != id || pre.num("expiresAt") < time.Now().UnixMilli() || !sameJSON(pre.obj("input"), input) || pre.num("generation") != row.num("generation") || row.str("operation") != "" || row.obj("upgrade") != nil {
		return nil, errors.New("预检已失效，请重新确认")
	}
	list, err := s.list(id)
	if err != nil {
		return nil, err
	}
	_, digest := inventory(list)
	p, _ := s.policy(ctx, access)
	if digest != pre.str("inventory") || !reflect.DeepEqual(p, pre.obj("policy")) {
		return nil, errors.New("快照用量或配额已变化")
	}
	if original := pre.str("originalId"); original != "" && original != row.str("containerId") {
		return nil, errors.New("当前环境已变化")
	}
	opID := uuid.NewString()
	now := time.Now().UnixMilli()
	op := record{
		"id":            opID,
		"original":      row,
		"preflight":     pre,
		"environmentId": id,
		"input":         input,
		"requestKey":    key,
		"status":        "running",
		"phase":         "queued",
		"createdAt":     now,
		"updatedAt":     now,
		"snapshotId":    input["snapshotId"],
		"helperName":    "moss-snapshot-" + opID,
		"candidateName": "moss-restore-" + opID,
	}
	if input.str("action") == "create" {
		op["snapshotId"] = uuid.NewString()
	}
	if pre.flag("protection") {
		op["protectionId"] = uuid.NewString()
	}
	if input.str("action") == "restore" && input.flag("includesDataVolume") {
		op["newVolume"] = "moss-restore-" + opID + "-home"
	}
	data, err := json.Marshal(op)
	if err != nil {
		return nil, err
	}
	tx, err := s.store().db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if _, err = tx.Exec("INSERT INTO operations VALUES(?,?,?,?)", opID, id, key, string(data)); err != nil {
		return nil, err
	}
	if _, err = patchEnvironment(tx, id, record{"operation": opID}); err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	s.mu.Lock()
	delete(s.preflights, pre.str("token"))
	s.mu.Unlock()
	s.jobs.Add(1)
	go func() {
		defer s.jobs.Done()
		defer s.u.computers.lock(id)()
		job, err := oneRecord(s.store().db, "SELECT data FROM operations WHERE id=?", opID)
		if err == nil {
			s.run(job, false)
		}
	}()
	return op, nil
}
