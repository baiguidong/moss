package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

var imageDigest = regexp.MustCompile("^sha256:[a-f0-9]{64}$")
var releaseRef = regexp.MustCompile("^[a-zA-Z0-9][a-zA-Z0-9@._:/-]{0,254}$")
var semver = regexp.MustCompile("^[0-9]+[.][0-9]+[.][0-9]+$")
var programDir = regexp.MustCompile("^/opt/moss-releases/(bootstrap|[a-f0-9]{64})$")

func newerVersion(target, current string) bool {
	if !semver.MatchString(target) || !semver.MatchString(current) {
		return false
	}
	a, b := strings.Split(target, "."), strings.Split(current, ".")
	for i := range a {
		x, y := strings.TrimLeft(a[i], "0"), strings.TrimLeft(b[i], "0")
		if len(x) != len(y) {
			return len(x) > len(y)
		}
		if x != y {
			return x > y
		}
	}
	return false
}

type releaseTarget struct {
	Image string `json:"image"`
	Ref   string `json:"ref"`
}
type computerActivity struct {
	last      time.Time
	open      int
	upgrading bool
}
type releases struct {
	pass       sync.Mutex
	computers  *computers
	mu         sync.Mutex
	target     releaseTarget
	configured string
	activity   map[string]*computerActivity
	idle       time.Duration
	nextPull   time.Time
}

func newReleases(c *computers, configured string) (*releases, error) {
	idle, err := envInt("MOSS_CLOUD_UPGRADE_IDLE_SECONDS", 600, 1, 86400)
	if err != nil {
		return nil, err
	}
	r := &releases{computers: c, configured: configured, idle: time.Duration(idle) * time.Second, activity: map[string]*computerActivity{}}
	var data string
	err = c.store.db.QueryRow("SELECT value FROM settings WHERE name='release'").Scan(&data)
	if errors.Is(err, sql.ErrNoRows) {
		return r, nil
	}
	if err != nil {
		return nil, err
	}
	err = json.Unmarshal([]byte(data), &r.target)
	return r, err
}
func (r *releases) set(target releaseTarget) error {
	if !imageDigest.MatchString(target.Image) || !releaseRef.MatchString(target.Ref) {
		return errors.New("invalid release target")
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.target == target {
		return nil
	}
	data, err := json.Marshal(target)
	if err != nil {
		return err
	}
	if _, err = r.computers.store.db.Exec("INSERT OR REPLACE INTO settings VALUES('release',?)", string(data)); err != nil {
		return err
	}
	r.target = target
	r.nextPull = time.Time{}
	return nil
}
func (r *releases) current() releaseTarget { r.mu.Lock(); defer r.mu.Unlock(); return r.target }
func (r *releases) image() string {
	t := r.current()
	if t.Image != "" {
		return t.Image
	}
	return r.configured
}
func (r *releases) activityFor(id string) *computerActivity {
	a := r.activity[id]
	if a == nil {
		a = &computerActivity{last: time.Now()}
		r.activity[id] = a
	}
	return a
}
func (r *releases) enter(id string) (func(), error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	a := r.activityFor(id)
	if a.upgrading {
		return nil, &httpFailure{503, "云电脑正在更新，请稍后重试"}
	}
	a.open++
	a.last = time.Now()
	return func() { r.mu.Lock(); a.open--; a.last = time.Now(); r.mu.Unlock() }, nil
}
func imageRepo(ref string) string {
	ref, _, _ = strings.Cut(ref, "@")
	if colon := strings.LastIndex(ref, ":"); colon > strings.LastIndex(ref, "/") {
		ref = ref[:colon]
	}
	return ref
}
func (r *releases) resolve(ctx context.Context, t releaseTarget, scheduled bool) (engineImage, error) {
	d := r.computers.engine
	image, err := d.image(ctx, t.Image)
	if !engineStatus(err, 404) || envString("MOSS_OFFLINE_INSTALL", "0") == "1" || imageRepo(t.Ref) != imageRepo(r.configured) {
		return image, err
	}
	if scheduled {
		r.mu.Lock()
		tooEarly := time.Now().Before(r.nextPull)
		if !tooEarly {
			r.nextPull = time.Now().Add(5 * time.Minute)
		}
		r.mu.Unlock()
		if tooEarly {
			return image, err
		}
	}
	if err = d.imageStream(ctx, "/images/create?fromImage="+url.QueryEscape(t.Ref), nil); err != nil {
		return image, err
	}
	return d.image(ctx, t.Image)
}
func releaseEligible(host record, version string) bool {
	blockers, ok := host["blockers"].([]any)
	return ok && len(blockers) == 0 && !host.flag("maintenance") && newerVersion(version, host.str("version"))
}
func (r *releases) reconcile(ctx context.Context) error {
	if !r.pass.TryLock() {
		return nil
	}
	defer r.pass.Unlock()
	t := r.current()
	if t.Image == "" {
		return nil
	}
	c := r.computers
	rows, err := c.store.records("SELECT data FROM environments ORDER BY id")
	if err != nil {
		return err
	}
	image, resolveErr := r.resolve(ctx, t, true)
	version := image.Config.Labels["org.opencontainers.image.version"]
	for _, row := range rows {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if r.current() != t {
			break
		}
		id := row.str("id")
		report := func(status, reason string) {
			_, _ = c.store.patch(id, record{"autoUpgrade": record{"image": t.Image, "targetVersion": version, "status": status, "reason": reason}})
		}
		if row.obj("autoUpgrade").str("image") == t.Image && row.obj("autoUpgrade").str("status") == "paused" {
			continue
		}
		if resolveErr != nil || !semver.MatchString(version) || image.Os != "linux" {
			report("waiting", "等待兼容的目标镜像")
			continue
		}
		if row.str("state") != "ready" || row.str("desiredState") != "running" || row.str("operation") != "" {
			report("waiting", "等待环境就绪")
			continue
		}
		host, err := c.control(ctx, row, "status", nil)
		if err != nil {
			report("waiting", err.Error())
			continue
		}
		if host.str("version") == version {
			report("current", version)
			continue
		}
		r.mu.Lock()
		a := r.activityFor(id)
		if !releaseEligible(host, version) {
			a.last = time.Now()
		}
		eligible := r.target == t && a.open == 0 && time.Since(a.last) >= r.idle && releaseEligible(host, version)
		if eligible {
			a.upgrading = true
		}
		r.mu.Unlock()
		if !eligible {
			report("waiting", "等待云电脑连续空闲")
			continue
		}
		_, err = c.upgrade(ctx, id, image, func(h record) bool { return r.current() == t && releaseEligible(h, version) })
		r.mu.Lock()
		a.upgrading = false
		a.last = time.Now()
		r.mu.Unlock()
		if err != nil {
			var pause *pauseUpgrade
			if errors.As(err, &pause) {
				report("paused", err.Error())
			} else {
				report("waiting", err.Error())
			}
		} else {
			report("current", version)
		}
	}
	return resolveErr
}
func (c *computers) switchProgram(ctx context.Context, id, dir string) error {
	if !programDir.MatchString(dir) {
		return errors.New("invalid program directory")
	}
	_, err := c.engine.exec(ctx, id, "node", "-e", `const fs=require('fs');fs.rmSync('/opt/moss.next',{force:true});fs.symlinkSync(process.argv[1],'/opt/moss.next');fs.renameSync('/opt/moss.next','/opt/moss')`, dir)
	return err
}
func (c *computers) recoverUpgrade(ctx context.Context, row record) error {
	j := row.obj("upgrade")
	if j == nil {
		return nil
	}
	info, err := c.inspect(ctx, row)
	if err != nil {
		return err
	}
	if !info.State.Running {
		if err = c.engine.start(ctx, info.ID); err != nil {
			return err
		}
	}
	if j.flag("switchStarted") {
		if _, err = c.control(ctx, row, "status", nil); err == nil {
			if _, err = c.control(ctx, row, "drain", record{}); err != nil {
				return err
			}
		}
		if err = c.switchProgram(ctx, info.ID, j.str("previous")); err != nil {
			return err
		}
		if err = c.engine.restart(ctx, info.ID); err != nil {
			return err
		}
	} else {
		if _, err = c.control(ctx, row, "resume", record{}); err != nil {
			return err
		}
	}
	if _, err = c.ready(ctx, row, j.str("previousVersion")); err != nil {
		return err
	}
	if helper := j.str("helper"); helper != "" {
		labels := c.labels(row)
		labels["io.moss.role"] = "release-helper"
		if err = c.engine.removeContainer(ctx, helper, labels, true); err != nil {
			return err
		}
	}
	patch := record{"upgrade": nil, "state": "ready", "version": j.str("previousVersion"), "error": "升级已回退"}
	if j.flag("automatic") && j.flag("switchStarted") {
		patch["autoUpgrade"] = record{"image": j.str("image"), "status": "paused", "reason": "升级已回退"}
	}
	_, err = c.store.patch(row.str("id"), patch)
	return err
}

type pauseUpgrade struct{ error }

func (c *computers) upgrade(ctx context.Context, id string, image engineImage, eligible func(record) bool) (record, error) {
	defer c.lock(id)()
	row, err := c.store.get(id)
	if err != nil {
		return nil, err
	}
	if row.str("operation") != "" {
		return nil, errors.New("环境已有维护任务")
	}
	if row.obj("upgrade") != nil {
		if err = c.recoverUpgrade(ctx, row); err != nil {
			return nil, err
		}
		row, err = c.store.get(id)
		if err != nil {
			return nil, err
		}
	}
	info, err := c.inspect(ctx, row)
	if err != nil {
		return nil, err
	}
	if !info.State.Running {
		return nil, errors.New("请先启动云电脑")
	}
	baseID := row.str("programImage")
	if baseID == "" {
		baseID = info.Image
	}
	base, err := c.engine.image(ctx, baseID)
	if err != nil {
		return nil, err
	}
	for _, key := range []string{"io.moss.web.runtime", "io.moss.web.data-schema"} {
		if base.Config.Labels[key] == "" || base.Config.Labels[key] != image.Config.Labels[key] {
			return nil, &pauseUpgrade{errors.New("运行时或数据格式不兼容")}
		}
	}
	version := image.Config.Labels["org.opencontainers.image.version"]
	if version == "" || image.Os != "linux" || base.Architecture != image.Architecture || !imageDigest.MatchString(image.ID) {
		return nil, &pauseUpgrade{errors.New("发行镜像不兼容")}
	}
	before, err := c.control(ctx, row, "status", nil)
	if err != nil {
		return nil, err
	}
	if before.str("version") == version {
		return c.store.patch(id, record{"version": version})
	}
	if eligible != nil && !eligible(before) {
		return nil, errors.New("等待云电脑空闲")
	}
	previous, err := c.engine.exec(ctx, info.ID, "readlink", "-f", "/opt/moss")
	if err != nil {
		return nil, err
	}
	if !programDir.MatchString(previous) {
		return nil, errors.New("原程序目录无效")
	}
	dir := "/opt/moss-releases/" + strings.TrimPrefix(image.ID, "sha256:")
	helper := "moss-release-" + token()
	j := record{"previous": previous, "previousVersion": before.str("version"), "image": image.ID, "helper": helper, "automatic": eligible != nil}
	row, err = c.store.patch(id, record{"upgrade": j, "state": "upgrading"})
	if err != nil {
		return nil, err
	}
	if err = c.installProgram(ctx, row, info.ID, helper, image.ID, dir, version, eligible); err != nil {
		if rollback := c.recoverUpgrade(context.WithoutCancel(ctx), row); rollback != nil {
			return nil, &pauseUpgrade{fmt.Errorf("%w (rollback: %v)", err, rollback)}
		}
		if row.obj("upgrade").flag("switchStarted") {
			return nil, &pauseUpgrade{err}
		}
		return nil, err
	}
	return c.store.patch(id, record{"upgrade": nil, "state": "ready", "version": version, "programImage": image.ID, "error": nil})
}
func (c *computers) installProgram(ctx context.Context, row record, id, helper, image, dir, version string, eligible func(record) bool) error {
	if _, err := c.control(ctx, row, "drain", record{}); err != nil {
		return err
	}
	labels := c.labels(row)
	labels["io.moss.role"] = "release-helper"
	h, err := c.engine.create(ctx, helper, record{"Image": image, "Labels": labels, "Entrypoint": []string{"/bin/true"}})
	if err != nil {
		return err
	}
	if _, err = c.engine.exec(ctx, id, "mkdir", "-p", dir); err != nil {
		return err
	}
	archive, err := c.engine.request(ctx, "GET", "/containers/"+h+"/archive?path=/opt/moss-releases/bootstrap/.", nil)
	if err != nil {
		return err
	}
	err = c.engine.call(ctx, "PUT", "/containers/"+id+"/archive?path="+url.QueryEscape(dir), archive.Body, nil)
	archive.Body.Close()
	if err != nil {
		return err
	}
	if _, err = c.engine.exec(ctx, id, "env", "ELECTRON_RUN_AS_NODE=1", dir+"/ui/node_modules/electron/dist/electron", "--version"); err != nil {
		return err
	}
	if eligible != nil {
		status, err := c.control(ctx, row, "status", nil)
		if err != nil {
			return err
		}
		status["maintenance"] = false
		if !eligible(status) {
			return errors.New("云电脑状态或升级目标已变更")
		}
		if _, err = c.control(ctx, row, "drain", record{}); err != nil {
			return err
		}
	}
	journal := row.obj("upgrade")
	journal["switchStarted"] = true
	if _, err = c.store.patch(row.str("id"), record{"upgrade": journal}); err != nil {
		return err
	}
	if err = c.switchProgram(ctx, id, dir); err != nil {
		return err
	}
	if err = c.engine.restart(ctx, id); err != nil {
		return err
	}
	if _, err = c.ready(ctx, row, version); err != nil {
		return err
	}
	return c.engine.removeContainer(ctx, h, labels, true)
}
