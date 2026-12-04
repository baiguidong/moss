package main

import (
	"bytes"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"syscall"
	"time"
)

type joinTicket struct {
	Origin string
	CA     string
	Secret string
}

func workerDir() string {
	if dir := os.Getenv("MOSS_WORKER_STATE"); dir != "" {
		return dir
	}
	return "/worker"
}

func join(dir, encoded string) error {
	data, err := base64.RawURLEncoding.DecodeString(encoded)
	var ticket joinTicket
	if err != nil || json.Unmarshal(data, &ticket) != nil || !origin(ticket.Origin) ||
		!regexp.MustCompile("^[A-Za-z0-9_-]{43}$").MatchString(ticket.Secret) {
		return errors.New("加入凭据格式错误")
	}
	roots := x509.NewCertPool()
	if !roots.AppendCertsFromPEM([]byte(ticket.CA)) {
		return errors.New("加入凭据中的控制端证书无效")
	}
	lock, err := os.OpenFile(filepath.Join(dir, "join.lock"), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer lock.Close()
	if err = syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		return errors.New("另一个加入操作正在执行")
	}

	var bound binding
	bindingFile := filepath.Join(dir, "binding.json")
	data, err = os.ReadFile(bindingFile)
	if err == nil {
		if err = json.Unmarshal(data, &bound); err != nil {
			return err
		}
		if bound.Control != ticket.Origin {
			return fmt.Errorf("Worker 已绑定其他控制端 %s", bound.Control)
		}
		// Legacy bindings have no pending registration step. For ticket joins,
		// keep retrying the controller until its registry write is acknowledged.
		if _, err := os.Stat(filepath.Join(dir, "join-confirmed")); err == nil || bound.ControlCA == "" {
			fmt.Println("已接入", bound.Control)
			return nil
		}
	} else if !os.IsNotExist(err) {
		return err
	}

	pem, err := os.ReadFile(filepath.Join(dir, "server.crt"))
	if err != nil {
		return err
	}
	cert, err := certificate(string(pem))
	if err != nil {
		return err
	}
	if len(cert.IPAddresses) != 1 || cert.IPAddresses[0].To4() == nil {
		return errors.New("Worker 证书需要包含部署时设置的 IPv4 地址")
	}
	challenge := make([]byte, 32)
	if _, err := rand.Read(challenge); err != nil {
		return err
	}
	code := hex.EncodeToString(challenge)
	challengeFile := filepath.Join(dir, "join-code")
	if err := os.WriteFile(challengeFile, []byte(code), 0600); err != nil {
		return err
	}
	defer os.Remove(challengeFile)
	id := cert.Subject.CommonName
	payload, err := json.Marshal(map[string]string{"id": id, "endpoint": "https://" + cert.IPAddresses[0].String() + ":9443", "ca": string(pem), "code": code})
	if err != nil {
		return err
	}
	req, err := http.NewRequest("POST", ticket.Origin+"/_moss/worker-join", bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+ticket.Secret)
	req.Header.Set("Content-Type", "application/json")
	client := http.Client{
		Timeout:       20 * time.Second,
		Transport:     &http.Transport{TLSClientConfig: &tls.Config{RootCAs: roots, MinVersion: tls.VersionTLS12}},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("连接控制端失败: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		var result struct{ Error string }
		_ = json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&result)
		return fmt.Errorf("接入失败 (HTTP %d): %s", resp.StatusCode, result.Error)
	}
	data, err = os.ReadFile(bindingFile)
	if err != nil || json.Unmarshal(data, &bound) != nil || bound.Control != ticket.Origin {
		return errors.New("节点尚未完成控制端回连验证")
	}
	if err := os.WriteFile(filepath.Join(dir, "join-confirmed"), []byte(id), 0600); err != nil {
		return err
	}
	fmt.Println("已接入", bound.Control)
	return nil
}
