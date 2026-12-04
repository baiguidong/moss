package main

import (
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/google/uuid"
)

//go:generate node --input-type=module -e "import {writeFileSync} from 'node:fs'; import {RESTORE_GUARD} from '../../cloud/restore-guard.mjs'; writeFileSync('guest/restore-guard.cjs',RESTORE_GUARD)"

// Guest-side program and database validation, run in an isolated snapshot
// helper using the personal computer image's Node and Python executables.
//
//go:embed guest/restore-guard.cjs
var restoreGuard string

func freeDisk(dir string) (int64, error) {
	var st syscall.Statfs_t
	if err := syscall.Statfs(dir, &st); err != nil {
		return 0, err
	}
	return int64(st.Bavail) * int64(st.Bsize), nil
}
func (s *snapshotService) labels(row, op record) map[string]string {
	labels := s.u.computers.labels(row)
	labels["io.moss.snapshot-operation"] = op.str("id")
	return labels
}
func (s *snapshotService) home(ctx context.Context, row record, info engineContainer) (string, error) {
	name := row.str("homeVolume")
	if info.ID != "" {
		if len(info.Mounts) != 1 || info.Mounts[0].Type != "volume" || info.Mounts[0].Destination != "/home/moss" {
			return "", errors.New("需要独立 HOME 数据卷")
		}
		name = info.Mounts[0].Name
	}
	if name == "" {
		return "", errors.New("数据卷记录缺失")
	}
	v, err := s.u.computers.engine.volume(ctx, name)
	if err != nil {
		return "", err
	}
	if v.Driver != "local" || len(v.Options) > 0 {
		return "", errors.New("需要 Docker 本地私有数据卷")
	}
	return name, verifyLabels(v.Labels, s.u.computers.labels(row))
}
func (s *snapshotService) helper(ctx context.Context, row, op record, name, image, volume string, readOnly bool) error {
	d := s.u.computers.engine
	labels := s.labels(row, op)
	labels["io.moss.role"] = "snapshot-helper"
	mounts := []record{}
	if volume != "" {
		if _, err := d.volume(ctx, volume); err != nil {
			return err
		}
		mounts = append(mounts, record{"Type": "volume", "Source": volume, "Target": "/volume", "ReadOnly": readOnly, "VolumeOptions": record{"NoCopy": true}})
	}
	config := record{
		"Image":       image,
		"User":        "0",
		"Labels":      labels,
		"Entrypoint":  []string{"/bin/sleep", "infinity"},
		"Cmd":         []string{},
		"Env":         []string{"NODE_OPTIONS=", "LD_PRELOAD=", "LD_LIBRARY_PATH="},
		"Healthcheck": record{"Test": []string{"NONE"}},
		"HostConfig": record{
			"NetworkMode":    "none",
			"ReadonlyRootfs": true,
			"CapDrop":        []string{"ALL"},
			"CapAdd":         []string{"DAC_READ_SEARCH"},
			"SecurityOpt":    []string{"no-new-privileges"},
			"PidsLimit":      64,
			"Memory":         512 << 20,
			"RestartPolicy":  record{"Name": "no"},
			"Mounts":         mounts,
		},
	}
	_, err := d.create(ctx, name, config)
	if err != nil && !engineStatus(err, 409) {
		return err
	}
	info, err := d.container(ctx, name, false)
	if err != nil {
		return err
	}
	if err = verifyLabels(info.Config.Labels, labels); err != nil {
		return err
	}
	return d.start(ctx, info.ID)
}
func (s *snapshotService) diskUsage(ctx context.Context, row record, volume string, measure bool) (int64, int64, error) {
	op := record{"id": uuid.NewString()}
	name := "moss-snapshot-check-" + op.str("id")
	d := s.u.computers.engine
	defer d.removeContainer(context.WithoutCancel(ctx), name, s.labels(row, op), false)
	if err := s.helper(ctx, row, op, name, s.u.releases.image(), volume, true); err != nil {
		return 0, 0, err
	}
	var size int64
	if measure {
		out, err := d.exec(ctx, name, "du", "-sb", "/volume")
		if err != nil {
			return 0, 0, err
		}
		fields := strings.Fields(out)
		if len(fields) < 1 {
			return 0, 0, errors.New("missing volume size")
		}
		size, err = strconv.ParseInt(fields[0], 10, 64)
		if err != nil {
			return 0, 0, err
		}
	}
	path := "/"
	if volume != "" {
		path = "/volume"
	}
	out, err := d.exec(ctx, name, "df", "-Pk", path)
	if err != nil {
		return 0, 0, err
	}
	lines := strings.Split(out, "\n")
	fields := strings.Fields(lines[len(lines)-1])
	if len(fields) < 4 {
		return 0, 0, errors.New("missing free disk space")
	}
	kb, err := strconv.ParseInt(fields[3], 10, 64)
	return size, kb * 1024, err
}
func (s *snapshotService) stage(op record, phase string, fields record) error {
	op["phase"] = phase
	op["updatedAt"] = time.Now().UnixMilli()
	for k, v := range fields {
		op[k] = v
	}
	data, err := json.Marshal(op)
	if err != nil {
		return err
	}
	_, err = s.store().db.Exec("UPDATE operations SET data=? WHERE id=?", string(data), op.str("id"))
	return err
}
func (s *snapshotService) dir(env, id string) (string, error) {
	if !environmentPattern.MatchString(env) {
		return "", errors.New("invalid environment")
	}
	if _, err := uuid.Parse(id); err != nil || len(id) != 36 {
		return "", errors.New("invalid snapshot ID")
	}
	return filepath.Join(s.root, env, id), nil
}
func (s *snapshotService) verify(snap record) error {
	dir, err := s.dir(snap.str("environmentId"), snap.str("id"))
	if err != nil {
		return err
	}
	manifest, err := os.ReadFile(filepath.Join(dir, "manifest.json"))
	if err != nil {
		return err
	}
	var saved record
	if err = json.Unmarshal(manifest, &saved); err != nil || !sameJSON(saved, snap) {
		return errors.New("快照 manifest 与记录不符")
	}
	files := snap.obj("files")
	expected := []string{"image.tar"}
	if snap.flag("includesDataVolume") {
		expected = append(expected, "home.tar")
	}
	if len(files) != len(expected) {
		return errors.New("快照范围不匹配")
	}
	for _, name := range expected {
		f, err := os.Open(filepath.Join(dir, name))
		if err != nil {
			return err
		}
		h := sha256.New()
		size, err := io.Copy(h, f)
		f.Close()
		if err != nil {
			return err
		}
		if size != files.obj(name).num("bytes") || fmt.Sprintf("%x", h.Sum(nil)) != files.obj(name).str("sha256") {
			return errors.New("快照归档已损坏")
		}
	}
	return nil
}
func (s *snapshotService) writeArchive(ctx context.Context, op record, path string, src io.Reader, limit int64) (record, error) {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	h := sha256.New()
	w := io.MultiWriter(f, h)
	var written int64
	next := time.Now()
	for {
		if err = ctx.Err(); err != nil {
			return nil, err
		}
		if time.Now().After(next) {
			free, err := freeDisk(s.root)
			if err != nil {
				return nil, err
			}
			if free < 64<<20 {
				return nil, errors.New("快照磁盘空间不足")
			}
			if err = s.stage(op, op.str("phase"), record{"transferredBytes": written}); err != nil {
				return nil, err
			}
			next = time.Now().Add(time.Second)
		}
		n, err := io.CopyN(w, src, min(4<<20, limit-written+1))
		written += n
		if written > limit {
			return nil, errors.New("归档超过可用快照额度")
		}
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, err
		}
	}
	if err = f.Sync(); err != nil {
		return nil, err
	}
	return record{"bytes": written, "sha256": fmt.Sprintf("%x", h.Sum(nil))}, nil
}
func (s *snapshotService) resumeOriginal(ctx context.Context, op record) error {
	if !op.obj("preflight").flag("originalRunning") || !op.flag("stopAttempted") || op.flag("originalResumed") || op.flag("promoted") {
		return nil
	}
	c := s.u.computers
	row := op.obj("original")
	if err := s.stage(op, "starting-original", nil); err != nil {
		return err
	}
	if err := c.engine.start(ctx, row.str("containerId")); err != nil {
		return err
	}
	if _, err := c.ready(ctx, row, ""); err != nil {
		return err
	}
	if _, err := c.control(ctx, row, "resume", record{"operationId": op.str("id")}); err != nil {
		return err
	}
	return s.stage(op, "starting-original", record{"originalResumed": true, "resumeError": nil})
}
func (s *snapshotService) stopOriginal(ctx context.Context, op record) error {
	c := s.u.computers
	row := op.obj("original")
	info, err := c.inspect(ctx, row)
	if engineStatus(err, 404) {
		return nil
	}
	if err != nil {
		return err
	}
	if err = s.stage(op, "stopping", record{"stopAttempted": true}); err != nil {
		return err
	}
	if info.State.Running {
		if !op.obj("preflight").flag("hostUnavailable") {
			if _, err = c.control(ctx, row, "drain", record{"operationId": op.str("id")}); err != nil {
				return err
			}
		} else if status, e := c.control(ctx, row, "status", nil); e == nil {
			if blocked(status) {
				return errors.New("原环境状态已变化")
			}
			if _, err = c.control(ctx, row, "drain", record{"operationId": op.str("id")}); err != nil {
				return err
			}
		}
		s.u.fenceTraffic(row.str("id"))
		if err = c.engine.stop(ctx, info.ID); err != nil {
			return err
		}
		stopped, err := c.engine.container(ctx, info.ID, false)
		if err != nil {
			return err
		}
		if stopped.State.Running || !op.obj("preflight").flag("hostUnavailable") && (stopped.State.OOMKilled || stopped.State.ExitCode == 137) {
			return errors.New("环境未正常停止")
		}
	}
	return nil
}
func (s *snapshotService) capture(ctx context.Context, op, row record, id string, automatic bool) (record, error) {
	c := s.u.computers
	d := c.engine
	info, err := c.inspect(ctx, row)
	if err != nil {
		return nil, err
	}
	dir, err := s.dir(row.str("id"), id)
	if err != nil {
		return nil, err
	}
	volume, err := s.home(ctx, row, info)
	if err != nil {
		return nil, err
	}
	ref := "moss-snapshot/" + c.store.installation + "/" + id
	if err = s.stage(op, "saving-system", record{"captureId": id, "imageReference": ref}); err != nil {
		return nil, err
	}
	if err = os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	var committed struct{ ID string }
	if err = d.call(ctx, "POST", "/commit?container="+url.QueryEscape(info.ID)+"&repo="+url.QueryEscape(ref)+"&pause=false", nil, &committed); err != nil {
		return nil, err
	}
	name := op.str("helperName")
	if err = s.helper(ctx, row, op, name, committed.ID, volume, true); err != nil {
		return nil, err
	}
	output, err := d.exec(ctx, name, "/usr/local/bin/node", "--no-warnings", "-e", restoreGuard)
	if err != nil {
		return nil, err
	}
	var program record
	if err = json.Unmarshal([]byte(output), &program); err != nil {
		return nil, err
	}
	image, err := d.image(ctx, committed.ID)
	if err != nil {
		return nil, err
	}
	files := record{}
	var total int64
	copyFile := func(name, route string) error {
		res, err := d.request(ctx, "GET", route, nil)
		if err != nil {
			return err
		}
		defer res.Body.Close()
		file, err := s.writeArchive(ctx, op, filepath.Join(dir, name), res.Body, op.obj("preflight").num("availableBytes")-total)
		if err != nil {
			return err
		}
		total += file.num("bytes")
		files[name] = file
		return nil
	}
	input := op.obj("input")
	withData := input.flag("includesDataVolume")
	volumes := []record{}
	if withData {
		if err = s.stage(op, "saving-data", nil); err != nil {
			return nil, err
		}
		if err = copyFile("home.tar", "/containers/"+name+"/archive?path=/volume/."); err != nil {
			return nil, err
		}
		volumes = append(volumes, record{"target": "/home/moss", "archive": "home.tar"})
	}
	if err = d.removeContainer(ctx, name, s.labels(row, op), false); err != nil {
		return nil, err
	}
	if !automatic {
		if err = s.resumeOriginal(ctx, op); err != nil {
			return nil, err
		}
	}
	if err = s.stage(op, "packaging", nil); err != nil {
		return nil, err
	}
	if err = copyFile("image.tar", "/images/"+url.PathEscape(committed.ID)+"/get"); err != nil {
		return nil, err
	}
	title := input.str("name")
	if title == "" {
		title = "环境快照 " + time.Now().Format("2006-01-02 15:04")
	}
	notes := input.str("notes")
	if automatic {
		title = "恢复前自动保护"
		notes = ""
	}
	snap := record{
		"id":                 id,
		"environmentId":      row.str("id"),
		"format":             1,
		"state":              "ready",
		"includesDataVolume": withData,
		"volumes":            volumes,
		"name":               title,
		"notes":              notes,
		"automatic":          automatic,
		"createdAt":          time.Now().UnixMilli(),
		"dataSchema":         program["dataSchema"],
		"version":            program["version"],
		"programDigest":      program["programDigest"],
		"architecture":       image.Architecture,
		"imageId":            committed.ID,
		"imageReference":     ref,
		"bytes":              total,
		"files":              files,
	}
	data, err := json.Marshal(snap)
	if err != nil {
		return nil, err
	}
	f, err := os.OpenFile(filepath.Join(dir, "manifest.json"), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return nil, err
	}
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	f.Close()
	if err != nil {
		return nil, err
	}
	handle, err := os.Open(dir)
	if err != nil {
		return nil, err
	}
	err = handle.Sync()
	handle.Close()
	if err != nil {
		return nil, err
	}
	_, err = s.store().db.Exec("INSERT INTO snapshots VALUES(?,?,?)", id, row.str("id"), string(data))
	return snap, err
}
