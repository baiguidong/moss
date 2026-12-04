package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

type computers struct {
	store         *runtimeStore
	engine        *engineClient
	binding       binding
	gateway       string
	configuration limits
	locks         sync.Map
	client        *http.Client
}
type limits struct {
	memory, pids, nanoCPUs int64
	startup                time.Duration
}

func envString(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
func envInt(key string, fallback, min, max int) (int, error) {
	value := os.Getenv(key)
	if value == "" {
		return fallback, nil
	}
	n, err := strconv.Atoi(value)
	if err != nil || n < min || n > max {
		return 0, fmt.Errorf("invalid %s", key)
	}
	return n, nil
}
func newComputers(store *runtimeStore, b binding) (*computers, error) {
	memory, err := envInt("MOSS_CLOUD_MEMORY_MB", 1024, 256, 1048576)
	if err != nil {
		return nil, err
	}
	pids, err := envInt("MOSS_CLOUD_PIDS", 512, 64, 65536)
	if err != nil {
		return nil, err
	}
	startup, err := envInt("MOSS_CLOUD_STARTUP_TIMEOUT_SECONDS", 300, 30, 900)
	if err != nil {
		return nil, err
	}
	cpu, err := strconv.ParseFloat(envString("MOSS_CLOUD_CPUS", "1"), 64)
	if err != nil || !(cpu >= 0.1 && cpu <= 256) {
		return nil, errors.New("invalid MOSS_CLOUD_CPUS")
	}
	hostname, err := os.Hostname()
	if err != nil {
		return nil, err
	}
	return &computers{store: store, engine: newEngineClient(), binding: b, gateway: envString("MOSS_CLOUD_GATEWAY_CONTAINER", hostname),
		configuration: limits{int64(memory) << 20, int64(pids), int64(cpu * 1e9), time.Duration(startup) * time.Second},
		client:        &http.Client{Transport: &http.Transport{}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}, nil
}
func (c *computers) lock(id string) func() {
	v, _ := c.locks.LoadOrStore(id, &sync.Mutex{})
	m := v.(*sync.Mutex)
	m.Lock()
	return m.Unlock
}
func (c *computers) name(r record) string {
	return "moss-" + c.store.installation[:12] + "-" + r.str("id")
}
func (c *computers) labels(r record) map[string]string {
	return map[string]string{"io.moss.installation": c.store.installation, "io.moss.environment": r.str("id"), "io.moss.user": r.str("userId"), "io.moss.org": r.str("orgId")}
}
func (c *computers) attach(ctx context.Context, r record) error {
	var network struct {
		ID         string
		Labels     map[string]string
		Containers map[string]struct{ Name string }
	}
	route := "/networks/" + url.PathEscape(c.name(r))
	err := c.engine.call(ctx, "GET", route, nil, &network)
	if engineStatus(err, 404) {
		err = c.engine.call(ctx, "POST", "/networks/create", record{"Name": c.name(r), "Driver": "bridge", "CheckDuplicate": true, "Labels": c.labels(r)}, nil)
		if err != nil && !engineStatus(err, 409) {
			return err
		}
		err = c.engine.call(ctx, "GET", route, nil, &network)
	}
	if err != nil {
		return err
	}
	if err = verifyLabels(network.Labels, c.labels(r)); err != nil {
		return err
	}
	err = c.engine.call(ctx, "POST", "/networks/"+network.ID+"/connect", record{"Container": c.gateway, "EndpointConfig": record{"Aliases": []string{"moss-cloud-gateway"}, "GwPriority": -1}}, nil)
	if err != nil && (strings.Contains(err.Error(), "already exists") || strings.Contains(err.Error(), "already connected")) {
		return nil
	}
	return err
}
func (c *computers) inspect(ctx context.Context, r record) (engineContainer, error) {
	id := r.str("containerId")
	if id == "" {
		id = c.name(r)
	}
	info, err := c.engine.container(ctx, id, false)
	if err != nil {
		return info, err
	}
	if r.str("containerId") != "" && info.ID != r.str("containerId") {
		return info, errors.New("personal container identity changed")
	}
	return info, verifyLabels(info.Config.Labels, c.labels(r))
}
func (c *computers) target(ctx context.Context, r record) (*url.URL, error) {
	info, err := c.inspect(ctx, r)
	if err != nil {
		return nil, err
	}
	ip := net.ParseIP(info.NetworkSettings.Networks[c.name(r)].IPAddress)
	if !info.State.Running || ip == nil {
		return nil, errors.New("云电脑尚未启动")
	}
	return &url.URL{Scheme: "http", Host: net.JoinHostPort(ip.String(), "43128")}, nil
}
func fetchJSON(ctx context.Context, client *http.Client, method, address string, headers http.Header, body any, result any) error {
	var reader *strings.Reader
	if body == nil {
		reader = strings.NewReader("")
	} else {
		data, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = strings.NewReader(string(data))
	}
	req, err := http.NewRequestWithContext(ctx, method, address, reader)
	if err != nil {
		return err
	}
	for k, v := range headers {
		req.Header[k] = v
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		var message struct{ Error string }
		_ = json.NewDecoder(resp.Body).Decode(&message)
		if message.Error == "" {
			message.Error = http.StatusText(resp.StatusCode)
		}
		return &httpFailure{resp.StatusCode, message.Error}
	}
	if result == nil {
		return nil
	}
	return json.NewDecoder(resp.Body).Decode(result)
}

type httpFailure struct {
	status  int
	message string
}

func (e *httpFailure) Error() string { return e.message }
func (c *computers) control(ctx context.Context, r record, endpoint string, body any) (record, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	target, err := c.target(ctx, r)
	if err != nil {
		return nil, err
	}
	method := "GET"
	if body != nil {
		method = "POST"
	}
	var result record
	err = fetchJSON(ctx, c.client, method, target.String()+"/internal/"+endpoint, http.Header{"X-Moss-Control": {r.str("controlToken")}}, body, &result)
	return result, err
}
func (c *computers) ready(ctx context.Context, r record, version string) (record, error) {
	ctx, cancel := context.WithTimeout(ctx, c.configuration.startup)
	defer cancel()
	for {
		check, stop := context.WithTimeout(ctx, 2*time.Second)
		status, err := c.control(check, r, "status", nil)
		stop()
		if err == nil && (version == "" || status.str("version") == version) {
			return status, nil
		}
		select {
		case <-ctx.Done():
			return nil, fmt.Errorf("云电脑启动未完成: %w", ctx.Err())
		case <-time.After(time.Second):
		}
	}
}
func (c *computers) config(r record, image, volume string, restored bool, imageEnv []string) record {
	env := map[string]string{}
	for _, entry := range imageEnv {
		k, _, _ := strings.Cut(entry, "=")
		env[k] = ""
	}
	managed := map[string]string{
		"HOME":                        "/home/moss",
		"MOSS_HOME":                   "/home/moss/.moss",
		"MOSS_CONFIG_DIR":             "/home/moss/.moss",
		"MOSS_WEB_MODE":               "1",
		"MOSS_WEB_HOST":               "0.0.0.0",
		"MOSS_WEB_PORT":               "43128",
		"MOSS_WEB_NODE_PATH":          "/usr/local/bin/node",
		"MOSS_WEB_PYTHON_PATH":        "/usr/bin/python3",
		"MOSS_WEB_ORIGIN":             c.binding.Origin,
		"MOSS_WEB_OWNER_ID":           r.str("userId"),
		"MOSS_WEB_OWNER_ORG_ID":       r.str("orgId"),
		"MOSS_ENVIRONMENT_ID":         r.str("id"),
		"MOSS_ENVIRONMENT_GENERATION": strconv.FormatInt(r.num("generation"), 10),
		"MOSS_WEB_CONTROL_TOKEN":      r.str("controlToken"),
		"MOSS_WEB_AUTH_SERVER":        "http://moss-cloud-gateway:43128/_moss-auth",
		"MOSS_WEB_PREVIEW_DOMAIN":     c.binding.Preview,
		"MOSS_RESTORED_PAUSED":        "0",
		"PATH":                        "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
		"NODE_ENV":                    "production",
		"LANG":                        "C.UTF-8",
		"SHELL":                       "/bin/bash",
		"USE_BUILTIN_RIPGREP":         "0",
	}
	for k, v := range managed {
		env[k] = v
	}
	if restored {
		env["MOSS_RESTORED_PAUSED"] = "1"
	}
	payload := make([]string, 0, len(env))
	for k, v := range env {
		payload = append(payload, k+"="+v)
	}
	labels := c.labels(r)
	labels["io.moss.role"] = "personal-computer"
	return record{"Image": image, "User": "moss", "WorkingDir": "/opt/moss/ui", "Labels": labels, "Env": payload,
		"Entrypoint": []string{"/usr/bin/tini", "--", "/usr/local/bin/moss-web-entrypoint"}, "Cmd": []string{},
		"HostConfig": record{
			"NetworkMode":   c.name(r),
			"Mounts":        []record{{"Type": "volume", "Source": volume, "Target": "/home/moss"}},
			"Memory":        c.configuration.memory,
			"NanoCpus":      c.configuration.nanoCPUs,
			"PidsLimit":     c.configuration.pids,
			"ShmSize":       256 << 20,
			"RestartPolicy": record{"Name": "unless-stopped"},
			"LogConfig":     record{"Type": "local", "Config": record{"max-size": "10m", "max-file": "3"}},
		}}
}

func (c *computers) ensure(ctx context.Context, id, image string) (record, error) {
	defer c.lock(id)()
	r, err := c.store.get(id)
	if err != nil || r.str("operation") != "" {
		return r, err
	}
	if err = c.attach(ctx, r); err != nil {
		return nil, err
	}
	info, err := c.inspect(ctx, r)
	if engineStatus(err, 404) && r.str("containerId") == "" {
		im, err := c.engine.image(ctx, image)
		if err != nil {
			return nil, err
		}
		if im.Os != "linux" {
			return nil, errors.New("a Linux WebUI image is required")
		}
		volume, err := c.engine.createVolume(ctx, c.name(r)+"-home", c.labels(r))
		if err != nil {
			return nil, err
		}
		_, err = c.engine.create(ctx, c.name(r), c.config(r, im.ID, volume.Name, false, nil))
		if err != nil && !engineStatus(err, 409) {
			return nil, err
		}
		r, err = c.store.patch(id, record{"homeVolume": volume.Name})
		if err != nil {
			return nil, err
		}
		info, err = c.inspect(ctx, r)
		if err != nil {
			return nil, err
		}
	} else if err != nil {
		return nil, err
	}
	r, err = c.store.patch(id, record{"containerId": info.ID, "state": "starting", "desiredState": "running", "error": nil})
	if err != nil {
		return nil, err
	}
	if !info.State.Running {
		if err = c.engine.start(ctx, info.ID); err != nil {
			return nil, err
		}
	}
	status, err := c.ready(ctx, r, "")
	if err != nil {
		return nil, err
	}
	if status.flag("maintenance") {
		if _, err = c.control(ctx, r, "resume", record{}); err != nil {
			return nil, err
		}
	}
	return c.store.patch(id, record{"state": "ready", "version": status["version"], "lastActiveAt": time.Now().UnixMilli()})
}
func (c *computers) stop(ctx context.Context, id string) (record, error) {
	defer c.lock(id)()
	r, err := c.store.get(id)
	if err != nil {
		return nil, err
	}
	if r.str("operation") != "" || r.obj("upgrade") != nil {
		return nil, errors.New("环境已有维护任务")
	}
	info, err := c.inspect(ctx, r)
	if err != nil {
		return nil, err
	}
	if info.State.Running {
		if _, err = c.control(ctx, r, "drain", record{}); err != nil {
			return nil, err
		}
		if err = c.engine.stop(ctx, info.ID); err != nil {
			_, _ = c.control(ctx, r, "resume", record{})
			return nil, err
		}
	}
	return c.store.patch(id, record{"desiredState": "stopped", "state": "stopped"})
}
