package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

var environmentPattern = regexp.MustCompile("^env-[a-f0-9]{24}$")

// Commit the routing generation and the operation journal together. After a
// crash recovery sees either the original mapping or the promoted candidate.
func (s *snapshotService) commitMapping(op record, fields record) error {
	tx, err := s.store().db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	row, err := oneRecord(tx, "SELECT data FROM environments WHERE id=?", op.str("environmentId"))
	if err != nil {
		return err
	}
	if row.str("operation") != op.str("id") {
		return errors.New("环境维护任务已变化")
	}
	if _, err = patchEnvironment(tx, row.str("id"), fields); err != nil {
		return err
	}
	data, err := json.Marshal(op)
	if err != nil {
		return err
	}
	if _, err = tx.Exec("UPDATE operations SET data=? WHERE id=?", string(data), op.str("id")); err != nil {
		return err
	}
	return tx.Commit()
}
func (s *snapshotService) restore(ctx context.Context, op record) error {
	row := op.obj("original")
	id := row.str("id")
	c := s.u.computers
	d := c.engine
	snap, err := s.get(id, op.str("snapshotId"))
	if err != nil {
		return err
	}
	if err = s.verify(snap); err != nil {
		return err
	}
	dir, err := s.dir(id, snap.str("id"))
	if err != nil {
		return err
	}
	if err = s.stage(op, "loading-image", nil); err != nil {
		return err
	}
	image, err := d.image(ctx, snap.str("imageId"))
	if engineStatus(err, 404) {
		f, err := os.Open(filepath.Join(dir, "image.tar"))
		if err != nil {
			return err
		}
		err = d.imageStream(ctx, "/images/load?quiet=1", f)
		f.Close()
		if err != nil {
			return err
		}
		image, err = d.image(ctx, snap.str("imageId"))
		if err != nil {
			return err
		}
	} else if err != nil {
		return err
	}
	base, err := d.image(ctx, s.u.releases.image())
	if err != nil {
		return err
	}
	if image.Os != "linux" || image.Architecture != base.Architecture || image.Architecture != snap.str("architecture") {
		return errors.New("快照架构不兼容")
	}
	if err = s.stopOriginal(ctx, op); err != nil {
		return err
	}
	currentDigest := row.str("programDigest")
	if protection := op.str("protectionId"); protection != "" {
		saved, err := s.capture(ctx, op, row, protection, true)
		if err != nil {
			return err
		}
		currentDigest = saved.str("programDigest")
	}
	volume := op.obj("preflight").str("homeVolume")
	helper := op.str("helperName")
	if snap.flag("includesDataVolume") {
		volume = op.str("newVolume")
		if err = s.stage(op, "restoring-data", nil); err != nil {
			return err
		}
		v, err := d.createVolume(ctx, volume, s.labels(row, op))
		if err != nil {
			return err
		}
		if err = s.helper(ctx, row, op, helper, base.ID, v.Name, false); err != nil {
			return err
		}
		f, err := os.Open(filepath.Join(dir, "home.tar"))
		if err != nil {
			return err
		}
		err = d.call(ctx, "PUT", "/containers/"+helper+"/archive?path=/volume", f, nil)
		f.Close()
		if err != nil {
			return err
		}
		if err = d.removeContainer(ctx, helper, s.labels(row, op), false); err != nil {
			return err
		}
	} else if currentDigest != snap.str("programDigest") || volume == "" {
		return errors.New("仅恢复环境需要兼容的程序和当前 HOME 数据卷")
	}
	if err = s.stage(op, "checking", nil); err != nil {
		return err
	}
	if err = s.helper(ctx, row, op, helper, image.ID, volume, true); err != nil {
		return err
	}
	out, err := d.exec(ctx, helper, "/usr/local/bin/node", "--no-warnings", "-e", restoreGuard)
	if err != nil {
		return err
	}
	var guest record
	if err = json.Unmarshal([]byte(out), &guest); err != nil {
		return err
	}
	if !sameJSON(guest["dataSchema"], snap["dataSchema"]) || guest.str("programDigest") != snap.str("programDigest") || guest.str("version") != snap.str("version") {
		return errors.New("快照程序或数据结构不兼容")
	}
	if err = d.removeContainer(ctx, helper, s.labels(row, op), false); err != nil {
		return err
	}
	candidate := row.selectFields("id", "userId", "orgId")
	candidate["controlToken"] = token()
	candidate["generation"] = row.num("generation") + 1
	config := c.config(candidate, image.ID, volume, true, image.Config.Env)
	labels := config["Labels"].(map[string]string)
	labels["io.moss.snapshot-operation"] = op.str("id")
	config.obj("HostConfig")["RestartPolicy"] = record{"Name": "no"}
	cid, err := d.create(ctx, op.str("candidateName"), config)
	if err != nil {
		return err
	}
	op["promoted"] = true
	op["candidateId"] = cid
	op["phase"] = "activating"
	retired, _ := row["retired"].([]any)
	retired = append(retired, record{
		"containerId": row.str("containerId"),
		"homeVolume":  row.str("homeVolume"),
		"retain":      op.obj("preflight").flag("hostUnavailable"),
		"expiresAt":   time.Now().Add(24 * time.Hour).UnixMilli(),
	})
	fields := record{
		"containerId":       cid,
		"homeVolume":        volume,
		"controlToken":      candidate["controlToken"],
		"generation":        candidate["generation"],
		"state":             "restoring",
		"automationsPaused": true,
		"programImage":      image.ID,
		"programDigest":     snap["programDigest"],
		"version":           snap["version"],
		"retired":           retired,
	}
	if err = s.commitMapping(op, fields); err != nil {
		op["promoted"] = false
		return err
	}
	s.u.fenceTraffic(id)
	return s.activate(ctx, op)
}
func (s *snapshotService) activate(ctx context.Context, op record) error {
	c := s.u.computers
	row, err := c.store.get(op.str("environmentId"))
	if err != nil {
		return err
	}
	if row.str("containerId") != op.str("candidateId") {
		return errors.New("恢复候选容器已变化")
	}
	original, originalErr := c.inspect(ctx, op.obj("original"))
	if originalErr != nil && !engineStatus(originalErr, 404) {
		return originalErr
	}
	if original.State.Running && original.ID != row.str("containerId") {
		if err = s.stopOriginal(ctx, op); err != nil {
			return err
		}
	}
	if _, err = c.inspect(ctx, row); err != nil {
		return err
	}
	if err = c.engine.start(ctx, row.str("containerId")); err != nil {
		return err
	}
	status, err := c.ready(ctx, row, row.str("version"))
	if err != nil {
		return err
	}
	if status.num("snapshotProtocol") != 1 || !status.flag("automationsPaused") {
		return errors.New("恢复后的 Host 未进入安全启动模式")
	}
	if err = c.engine.call(ctx, "POST", "/containers/"+row.str("containerId")+"/update", record{"RestartPolicy": record{"Name": "unless-stopped"}}, nil); err != nil {
		return err
	}
	_, err = c.store.patch(row.str("id"), record{"state": "ready", "desiredState": "running", "error": nil})
	return err
}
func (s *snapshotService) rollback(ctx context.Context, op record) error {
	c := s.u.computers
	old := op.obj("original")
	current, err := c.store.get(old.str("id"))
	if err != nil {
		return err
	}
	if err = s.stage(op, "rolling-back", record{"rollbackRequested": true}); err != nil {
		return err
	}
	candidate, err := c.engine.container(ctx, op.str("candidateId"), false)
	if err != nil {
		return err
	}
	if err = verifyLabels(candidate.Config.Labels, s.labels(old, op)); err != nil {
		return err
	}
	if candidate.State.Running {
		if err = c.engine.stop(ctx, candidate.ID); err != nil {
			return err
		}
	}
	patch := record{"retired": nil, "programImage": nil, "programDigest": nil, "automationsPaused": false, "error": op.str("error")}
	for k, v := range old {
		patch[k] = v
	}
	patch["operation"] = op.str("id")
	patch["generation"] = current.num("generation") + 1
	op["promoted"] = false
	op["rolledBack"] = true
	if err = s.commitMapping(op, patch); err != nil {
		op["promoted"] = true
		return err
	}
	s.u.fenceTraffic(old.str("id"))
	return s.resumeOriginal(ctx, op)
}
func (s *snapshotService) deleteImage(ctx context.Context, ref string) error {
	if ref == "" {
		return nil
	}
	err := s.u.computers.engine.call(ctx, "DELETE", "/images/"+url.PathEscape(ref), nil, nil)
	if engineStatus(err, 404) || engineStatus(err, 409) {
		return nil
	}
	return err
}
func (s *snapshotService) deleteSnapshot(ctx context.Context, op record) error {
	id := op.str("environmentId")
	snap, err := s.get(id, op.str("snapshotId"))
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	dir, err := s.dir(id, snap.str("id"))
	if err != nil {
		return err
	}
	if err = s.stage(op, "deleting", nil); err != nil {
		return err
	}
	if err = os.RemoveAll(dir); err != nil {
		return err
	}
	if err = s.deleteImage(ctx, snap.str("imageReference")); err != nil {
		return err
	}
	_, err = s.store().db.Exec("DELETE FROM snapshots WHERE environment=? AND id=?", id, snap.str("id"))
	return err
}
func (s *snapshotService) cleanup(ctx context.Context, op record) error {
	c := s.u.computers
	row := op.obj("original")
	labels := s.labels(row, op)
	if err := c.engine.removeContainer(ctx, op.str("helperName"), labels, false); err != nil {
		return err
	}
	if !op.flag("promoted") {
		if err := c.engine.removeContainer(ctx, op.str("candidateName"), labels, false); err != nil {
			return err
		}
		if volume := op.str("newVolume"); volume != "" {
			if err := c.engine.removeVolume(ctx, volume, labels); err != nil {
				return err
			}
		}
	}
	if id := op.str("captureId"); id != "" {
		_, err := s.get(row.str("id"), id)
		if errors.Is(err, sql.ErrNoRows) {
			dir, err := s.dir(row.str("id"), id)
			if err != nil {
				return err
			}
			if err = os.RemoveAll(dir); err != nil {
				return err
			}
			return s.deleteImage(ctx, op.str("imageReference"))
		} else if err != nil {
			return err
		}
	}
	return nil
}
func (s *snapshotService) run(op record, recovering bool) {
	ctx := s.u.ctx
	action := op.obj("input").str("action")
	var err error
	switch {
	case recovering && op.flag("rollbackRequested"):
		if op.flag("promoted") {
			err = s.rollback(ctx, op)
		}
		if err == nil {
			err = errors.New("恢复失败，已回退原环境")
		}
	case recovering && op.flag("promoted"):
		err = s.activate(ctx, op)
	case action == "delete":
		err = s.deleteSnapshot(ctx, op)
	case recovering && action == "create":
		if _, err = s.get(op.str("environmentId"), op.str("snapshotId")); err == nil {
			err = s.resumeOriginal(ctx, op)
		}
	case recovering:
		err = errors.New("快照任务已中断，原环境保留")
	case action == "create":
		if err = s.stopOriginal(ctx, op); err == nil {
			_, err = s.capture(ctx, op, op.obj("original"), op.str("snapshotId"), false)
		}
	case action == "restore":
		err = s.restore(ctx, op)
	default:
		err = errors.New("无效的快照操作")
	}
	if ctx.Err() != nil {
		return
	} // The durable journal is resumed on the next start.
	outcome := "completed"
	if err != nil {
		outcome = "failed"
		op["error"] = err.Error()
		if op.flag("promoted") {
			if err = s.rollback(ctx, op); err != nil {
				_ = s.stage(op, "activation-failed", record{"status": "attention", "error": fmt.Sprintf("%s；回退失败：%v", op.str("error"), err)})
				return
			}
		}
		if err = s.resumeOriginal(ctx, op); err != nil {
			_ = s.stage(op, "starting-original", record{"status": "attention", "resumeError": err.Error()})
			return
		}
	}
	if err = s.cleanup(ctx, op); err != nil {
		_ = s.stage(op, "cleanup-failed", record{"status": "attention", "cleanupError": err.Error()})
		return
	}
	op["phase"] = outcome
	op["status"] = outcome
	op["updatedAt"] = time.Now().UnixMilli()
	if err = s.commitMapping(op, record{"operation": nil}); err != nil {
		_ = s.stage(op, "cleanup-failed", record{"status": "attention", "cleanupError": err.Error()})
	}
}
func (s *snapshotService) collect(ctx context.Context) error {
	c := s.u.computers
	rows, err := c.store.records("SELECT data FROM environments")
	if err != nil {
		return err
	}
	for _, r := range rows {
		id := r.str("id")
		unlock := c.lock(id)
		err = s.collectOne(ctx, id)
		unlock()
		if err != nil {
			return err
		}
	}
	return nil
}
func (s *snapshotService) collectOne(ctx context.Context, id string) error {
	c := s.u.computers
	row, err := c.store.get(id)
	if err != nil {
		return err
	}
	if row.str("operation") != "" || row.obj("upgrade") != nil {
		return nil
	}
	retired, _ := row["retired"].([]any)
	kept := []any{}
	for _, item := range retired {
		fields, _ := item.(map[string]any)
		r := record(fields)
		if r.flag("retain") || r.num("expiresAt") > time.Now().UnixMilli() || r.str("containerId") == row.str("containerId") {
			kept = append(kept, item)
			continue
		}
		if id := r.str("containerId"); id != "" {
			if err := c.engine.removeContainer(ctx, id, c.labels(row), false); err != nil {
				kept = append(kept, item)
				continue
			}
		}
		if v := r.str("homeVolume"); v != "" && v != row.str("homeVolume") {
			if err = c.engine.removeVolume(ctx, v, c.labels(row)); err != nil {
				kept = append(kept, item)
				continue
			}
		}
	}
	if len(kept) != len(retired) {
		_, err = c.store.patch(id, record{"retired": kept})
	}
	return err
}

// A crash during preflight may precede the operation journal. Only reap
// helpers owned by this installation and an environment with no active job.
func (s *snapshotService) reapHelpers(ctx context.Context) error {
	c := s.u.computers
	filters, err := json.Marshal(map[string][]string{"label": {"io.moss.installation=" + c.store.installation, "io.moss.role=snapshot-helper"}})
	if err != nil {
		return err
	}
	var containers []struct {
		ID     string
		Labels map[string]string
	}
	if err = c.engine.call(ctx, "GET", "/containers/json?all=1&filters="+url.QueryEscape(string(filters)), nil, &containers); err != nil {
		return err
	}
	for _, container := range containers {
		row, err := c.store.get(container.Labels["io.moss.environment"])
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return err
		}
		if row.str("operation") != "" {
			continue
		}
		labels := c.labels(row)
		labels["io.moss.role"] = "snapshot-helper"
		if err = c.engine.removeContainer(ctx, container.ID, labels, false); err != nil {
			return err
		}
	}
	return nil
}
