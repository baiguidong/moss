package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const ownerLabel = "com.moss.server-app.owner"
const installationLabel = "com.moss.installation"
const packageLabel = "com.moss.package"

type object = map[string]any

type container struct {
	ID     string
	State  string
	Labels map[string]string
}
type network struct {
	ID         string
	Labels     map[string]string
	Containers map[string]json.RawMessage
}
type docker struct {
	client                *http.Client
	owner, gateway, image string
}

func engine(socket, owner, gateway, image string) *docker {
	dialer := &net.Dialer{Timeout: 10 * time.Second}
	transport := &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return dialer.DialContext(ctx, "unix", socket)
	}}
	return &docker{&http.Client{Transport: transport, Timeout: 3 * time.Minute}, owner, gateway, image}
}

type apiError struct {
	status  int
	message string
}

func (e *apiError) Error() string { return fmt.Sprintf("Docker HTTP %d: %s", e.status, e.message) }
func statusIs(err error, status int) bool {
	var e *apiError
	return errors.As(err, &e) && e.status == status
}

func (d *docker) request(ctx context.Context, method, path string, body any) (*http.Response, error) {
	var payload io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		payload = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, "http://docker/v1.48"+path, payload)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := d.client.Do(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode >= 300 {
		defer res.Body.Close()
		var response struct{ Message string }
		_ = json.NewDecoder(io.LimitReader(res.Body, 8192)).Decode(&response)
		return nil, &apiError{res.StatusCode, response.Message}
	}
	return res, nil
}

func (d *docker) call(ctx context.Context, method, path string, body, out any) error {
	res, err := d.request(ctx, method, path, body)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if out != nil {
		return json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(out)
	}
	_, err = io.Copy(io.Discard, res.Body)
	return err
}
func (d *docker) filter() string {
	b, _ := json.Marshal(map[string][]string{"label": {ownerLabel + "=" + d.owner}})
	return "?filters=" + url.QueryEscape(string(b))
}
func (d *docker) baseImage(ctx context.Context) (string, error) {
	var im struct{ ID string }
	path := "/images/" + url.PathEscape(d.image) + "/json"
	err := d.call(ctx, "GET", path, nil, &im)
	if statusIs(err, 404) {
		res, err := d.request(ctx, "POST", "/images/create?fromImage="+url.QueryEscape(d.image), nil)
		if err != nil {
			return "", err
		}
		defer res.Body.Close()
		dec := json.NewDecoder(res.Body)
		for {
			var event struct{ Error string }
			err := dec.Decode(&event)
			if err == io.EOF {
				break
			}
			if err != nil {
				return "", err
			}
			if event.Error != "" {
				return "", errors.New(event.Error)
			}
		}
		if err := d.call(ctx, "GET", path, nil, &im); err != nil {
			return "", err
		}
	} else if err != nil {
		return "", err
	}
	if im.ID == "" {
		return "", errors.New("missing Docker image ID")
	}
	return im.ID, nil
}
func (d *docker) ensureNetwork(ctx context.Context, id string) error {
	name := "moss-app-net-" + id
	path := "/networks/" + name
	var net network
	err := d.call(ctx, "GET", path, nil, &net)
	if statusIs(err, 404) {
		err = d.call(ctx, "POST", "/networks/create", object{"Name": name, "Driver": "bridge", "Labels": map[string]string{ownerLabel: d.owner, installationLabel: id}}, nil)
		if err != nil && !statusIs(err, 409) {
			return err
		}
		err = d.call(ctx, "GET", path, nil, &net)
	}
	if err != nil {
		return err
	}
	if net.Labels[ownerLabel] != d.owner || net.Labels[installationLabel] != id {
		return errors.New("unexpected app network ownership")
	}
	var gateway struct{ ID string }
	if err := d.call(ctx, "GET", "/containers/"+url.PathEscape(d.gateway)+"/json", nil, &gateway); err != nil {
		return err
	}
	if _, connected := net.Containers[gateway.ID]; connected {
		return nil
	}
	return d.call(ctx, "POST", path+"/connect", object{"Container": gateway.ID, "EndpointConfig": object{"GwPriority": -1}}, nil)
}
func (d *docker) start(ctx context.Context, id string) error {
	err := d.call(ctx, "POST", "/containers/"+id+"/start", nil, nil)
	if statusIs(err, 304) {
		return nil
	}
	return err
}
func (d *docker) stop(ctx context.Context, c *container) error {
	if c == nil || c.State != "running" {
		return nil
	}
	err := d.call(ctx, "POST", "/containers/"+c.ID+"/stop?t=60", nil, nil)
	if statusIs(err, 304) {
		return nil
	}
	return err
}
func (d *docker) remove(ctx context.Context, c *container) error {
	if c.Labels[ownerLabel] != d.owner {
		return errors.New("unexpected container ownership")
	}
	err := d.call(ctx, "DELETE", "/containers/"+c.ID+"?force=1", nil, nil)
	if statusIs(err, 404) {
		return nil
	}
	return err
}
func (d *docker) runtimeState(ctx context.Context, id string) (string, error) {
	var info struct {
		Config struct{ Labels map[string]string }
		State  struct {
			Running bool
			Health  struct{ Status string }
		}
	}
	err := d.call(ctx, "GET", "/containers/moss-app-"+id+"/json", nil, &info)
	if statusIs(err, 404) {
		return "missing", nil
	}
	if err != nil {
		return "", err
	}
	if info.Config.Labels[ownerLabel] != d.owner || info.Config.Labels[installationLabel] != id {
		return "", errors.New("unexpected container ownership")
	}
	if !info.State.Running {
		return "stopped", nil
	}
	switch info.State.Health.Status {
	case "healthy", "unhealthy", "starting":
		return info.State.Health.Status, nil
	default:
		return "unknown", nil
	}
}
func (d *docker) ready(ctx context.Context, id string) error {
	for i := 0; i < 25; i++ {
		var info struct {
			State struct {
				Running bool
				Health  struct{ Status string }
			}
		}
		if err := d.call(ctx, "GET", "/containers/"+id+"/json", nil, &info); err != nil {
			return err
		}
		if info.State.Running && info.State.Health.Status == "healthy" {
			return nil
		}
		if !info.State.Running || info.State.Health.Status == "unhealthy" {
			break
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(500 * time.Millisecond):
		}
	}
	return errors.New("app container did not pass /healthz")
}
func (d *docker) launch(ctx context.Context, id, sha, image, pkg, data string) error {
	net := "moss-app-net-" + id
	cfg := object{
		"Image": image, "User": "1000:1000", "WorkingDir": "/app", "Entrypoint": []string{"node"}, "Cmd": []string{"/app/server.mjs"},
		"Env":         []string{"PORT=8080", "MOSS_APP_DATA=/data", "NODE_ENV=production"},
		"Labels":      map[string]string{ownerLabel: d.owner, installationLabel: id, packageLabel: sha},
		"Healthcheck": object{"Test": []string{"CMD", "node", "-e", "fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"}, "Interval": 2 * time.Second, "Timeout": 2 * time.Second, "Retries": 3},
		"HostConfig": object{"NetworkMode": net, "Binds": []string{pkg + ":/app:ro", data + ":/data:rw"}, "ReadonlyRootfs": true,
			"CapDrop": []string{"ALL"}, "SecurityOpt": []string{"no-new-privileges"}, "Tmpfs": map[string]string{"/tmp": "rw,noexec,nosuid,size=32m"},
			"Memory": 256 << 20, "NanoCpus": 1000000000, "PidsLimit": 128, "Init": true, "RestartPolicy": object{"Name": "unless-stopped"},
			"LogConfig": object{"Type": "json-file", "Config": object{"max-size": "5m", "max-file": "2"}}},
		"NetworkingConfig": object{"EndpointsConfig": object{net: object{"Aliases": []string{"app-" + strings.ReplaceAll(id, "-", "") + "-" + sha[:16]}}}},
	}
	var c struct{ ID string }
	if err := d.call(ctx, "POST", "/containers/create?name=moss-app-"+id, cfg, &c); err != nil {
		return err
	}
	if err := d.start(ctx, c.ID); err != nil {
		return err
	}
	return d.ready(ctx, c.ID)
}
