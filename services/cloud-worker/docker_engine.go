package main

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

type engineClient struct {
	http *http.Client
}

type engineError struct {
	status  int
	message string
}

func (e *engineError) Error() string { return fmt.Sprintf("Docker HTTP %d: %s", e.status, e.message) }

func engineStatus(err error, status int) bool {
	var e *engineError
	return errors.As(err, &e) && e.status == status
}

func newEngineClient() *engineClient {
	socket := os.Getenv("MOSS_DOCKER_SOCKET")
	if socket == "" {
		socket = "/var/run/docker.sock"
	}
	dialer := net.Dialer{Timeout: 10 * time.Second}
	return &engineClient{http: &http.Client{Transport: &http.Transport{
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			return dialer.DialContext(ctx, "unix", socket)
		},
		ResponseHeaderTimeout: 3 * time.Minute,
	}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

func (d *engineClient) request(ctx context.Context, method, route string, payload any) (*http.Response, error) {
	var body io.Reader
	var contentType string
	switch value := payload.(type) {
	case nil:
	case io.Reader:
		body = value
		contentType = "application/x-tar"
	default:
		data, err := json.Marshal(value)
		if err != nil {
			return nil, err
		}
		body = bytes.NewReader(data)
		contentType = "application/json"
	}
	req, err := http.NewRequestWithContext(ctx, method, "http://docker/v1.48"+route, body)
	if err != nil {
		return nil, err
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	res, err := d.http.Do(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode >= 300 {
		defer res.Body.Close()
		var detail struct{ Message string }
		_ = json.NewDecoder(io.LimitReader(res.Body, 8192)).Decode(&detail)
		return nil, &engineError{res.StatusCode, detail.Message}
	}
	return res, nil
}

func (d *engineClient) call(ctx context.Context, method, route string, payload, result any) error {
	res, err := d.request(ctx, method, route, payload)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if result == nil {
		_, err = io.Copy(io.Discard, res.Body)
		return err
	}
	return json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(result)
}

type engineContainer struct {
	ID    string
	Image string
	State struct {
		Running, OOMKilled bool
		ExitCode           int
	}
	Config          struct{ Labels map[string]string }
	NetworkSettings struct {
		Networks map[string]struct{ IPAddress string }
	}
	Mounts []struct {
		Type, Name, Destination string
		RW                      bool
	}
	SizeRootFs, SizeRw int64
}
type engineImage struct {
	ID, Os, Architecture string
	Size                 int64
	Config               struct {
		Labels map[string]string
		Env    []string
	}
}
type engineVolume struct {
	Name, Driver    string
	Labels, Options map[string]string
}

func (d *engineClient) container(ctx context.Context, id string, size bool) (engineContainer, error) {
	var info engineContainer
	route := "/containers/" + url.PathEscape(id) + "/json"
	if size {
		route += "?size=1"
	}
	err := d.call(ctx, "GET", route, nil, &info)
	return info, err
}
func (d *engineClient) image(ctx context.Context, id string) (engineImage, error) {
	var image engineImage
	err := d.call(ctx, "GET", "/images/"+url.PathEscape(id)+"/json", nil, &image)
	return image, err
}
func (d *engineClient) volume(ctx context.Context, name string) (engineVolume, error) {
	var volume engineVolume
	err := d.call(ctx, "GET", "/volumes/"+url.PathEscape(name), nil, &volume)
	return volume, err
}
func (d *engineClient) createVolume(ctx context.Context, name string, labels map[string]string) (engineVolume, error) {
	var volume engineVolume
	err := d.call(ctx, "POST", "/volumes/create", map[string]any{"Name": name, "Labels": labels}, &volume)
	if err == nil {
		err = verifyLabels(volume.Labels, labels)
	}
	return volume, err
}
func verifyLabels(actual, expected map[string]string) error {
	for key, value := range expected {
		v, ok := actual[key]
		if !ok || v != value {
			return fmt.Errorf("Docker ownership mismatch (%s)", key)
		}
	}
	return nil
}
func (d *engineClient) create(ctx context.Context, name string, config any) (string, error) {
	var result struct{ ID string }
	err := d.call(ctx, "POST", "/containers/create?name="+url.QueryEscape(name), config, &result)
	return result.ID, err
}
func (d *engineClient) start(ctx context.Context, id string) error {
	err := d.call(ctx, "POST", "/containers/"+url.PathEscape(id)+"/start", nil, nil)
	if engineStatus(err, 304) {
		return nil
	}
	return err
}
func (d *engineClient) stop(ctx context.Context, id string) error {
	return d.call(ctx, "POST", "/containers/"+url.PathEscape(id)+"/stop?t=60", nil, nil)
}
func (d *engineClient) restart(ctx context.Context, id string) error {
	return d.call(ctx, "POST", "/containers/"+url.PathEscape(id)+"/restart?t=60", nil, nil)
}
func (d *engineClient) removeContainer(ctx context.Context, id string, labels map[string]string, removeVolumes bool) error {
	c, err := d.container(ctx, id, false)
	if engineStatus(err, 404) {
		return nil
	}
	if err != nil {
		return err
	}
	if err = verifyLabels(c.Config.Labels, labels); err != nil {
		return err
	}
	route := "/containers/" + url.PathEscape(c.ID) + "?force=1"
	if removeVolumes {
		route += "&v=1"
	}
	return d.call(ctx, "DELETE", route, nil, nil)
}
func (d *engineClient) removeVolume(ctx context.Context, id string, labels map[string]string) error {
	v, err := d.volume(ctx, id)
	if engineStatus(err, 404) {
		return nil
	}
	if err != nil {
		return err
	}
	if err = verifyLabels(v.Labels, labels); err != nil {
		return err
	}
	return d.call(ctx, "DELETE", "/volumes/"+url.PathEscape(id), nil, nil)
}

// Docker multiplexes stdout and stderr in frames with an 8-byte header.
func (d *engineClient) exec(ctx context.Context, container string, args ...string) (string, error) {
	var exec struct{ ID string }
	err := d.call(ctx, "POST", "/containers/"+url.PathEscape(container)+"/exec", map[string]any{
		"Cmd": args, "User": "0", "AttachStdout": true, "AttachStderr": true,
	}, &exec)
	if err != nil {
		return "", err
	}
	res, err := d.request(ctx, "POST", "/exec/"+url.PathEscape(exec.ID)+"/start", map[string]bool{"Detach": false, "Tty": false})
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	var out bytes.Buffer
	var header [8]byte
	for {
		_, err = io.ReadFull(res.Body, header[:])
		if err == io.EOF {
			break
		}
		if err != nil {
			return "", err
		}
		n := int64(binary.BigEndian.Uint32(header[4:]))
		if n+int64(out.Len()) > 8<<20 {
			return "", errors.New("Docker exec response too large")
		}
		if _, err = io.CopyN(&out, res.Body, n); err != nil {
			return "", err
		}
	}
	var status struct{ ExitCode int }
	if err = d.call(ctx, "GET", "/exec/"+url.PathEscape(exec.ID)+"/json", nil, &status); err != nil {
		return "", err
	}
	output := strings.TrimSpace(out.String())
	if status.ExitCode != 0 {
		if len(output) > 1500 {
			output = output[len(output)-1500:]
		}
		return "", fmt.Errorf("container command failed: %s", output)
	}
	return output, nil
}
func (d *engineClient) imageStream(ctx context.Context, route string, input io.Reader) error {
	var payload any
	if input != nil {
		payload = input
	}
	res, err := d.request(ctx, "POST", route, payload)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	decoder := json.NewDecoder(res.Body)
	for {
		var event struct{ Error string }
		if err = decoder.Decode(&event); err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		if event.Error != "" {
			return errors.New(event.Error)
		}
	}
}
