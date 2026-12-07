package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

type databaseConfig struct {
	Driver           string
	Filename         string
	Host             string
	Port             int
	Database         string
	UserEnv          string
	PasswordEnv      string
	ConnectionLimit  int
	ConnectTimeoutMs int
}

type config struct {
	home           string
	NewAPI         newAPIConfig
	Ragflow        ragConfig
	BootstrapAdmin bootstrapConfig
	CloudStorage   cloudStorageConfig
	Server         struct {
		Host      string
		PublicURL string
		Port      int
	}
	Auth     sessionOptions
	Storage  struct{ RootDir, DataDir string }
	OIDC     oidcConfig
	Database databaseConfig
}

func readConfig() (config, error) {
	var c config
	home, err := os.UserHomeDir()
	if err != nil {
		return c, err
	}
	root := os.Getenv("MOSS_SERVER_HOME")
	if root == "" {
		root = filepath.Join(home, ".moss", "server")
	}
	expand := func(s string) string {
		if s == "~" {
			return home
		}
		if strings.HasPrefix(s, "~/") {
			return filepath.Join(home, s[2:])
		}
		return s
	}
	root = expand(root)
	c.home = root
	path := os.Getenv("MOSS_SERVER_CONFIG")
	if path == "" {
		path = filepath.Join(root, "server.json")
	}
	c.CloudStorage = cloudStorageConfig{QuotaBytes: 100 << 30, UploadTtlMs: 7 * 86400000, Region: "us-east-1", Bucket: "moss-cloud-storage", ForcePathStyle: true}
	c.Ragflow = ragConfig{InstanceID: "default", AdminEmail: "admin@ragflow.io", UserDomain: "ragflow.com", PasswordLength: 6, RequestTimeoutMs: 15000}
	c.NewAPI.RequestTimeoutMs = 15000
	c.Auth = sessionOptions{3600, 30 * 86400, 90 * 86400}
	c.Storage.RootDir = root
	c.Storage.DataDir = filepath.Join(root, "var", "lib")
	c.OIDC = oidcConfig{Enabled: true, DesktopClientID: "moss-desktop", WebClientID: "moss-web", NewAPIClientID: "new-api"}
	c.Server.Host = "0.0.0.0"
	c.Server.Port = 43127
	c.Database = databaseConfig{Driver: "sqlite", Filename: filepath.Join(root, "moss-server.db"), Port: 3306, UserEnv: "MOSS_DB_USER", PasswordEnv: "MOSS_DB_PASSWORD", ConnectionLimit: 10, ConnectTimeoutMs: 10000}
	raw, err := os.ReadFile(expand(path))
	if errors.Is(err, os.ErrNotExist) {
		if err := os.MkdirAll(filepath.Dir(expand(path)), 0700); err != nil {
			return c, err
		}
		f, err := os.OpenFile(expand(path), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
		if err != nil {
			return c, err
		}
		_, err = f.WriteString("{}\n")
		closeErr := f.Close()
		if err != nil {
			return c, err
		}
		if closeErr != nil {
			return c, closeErr
		}
	} else if err != nil {
		return c, err
	}
	if strings.TrimSpace(string(raw)) != "" {
		if err := json.Unmarshal(raw, &c); err != nil {
			return c, err
		}
	}
	c.Storage.RootDir = expand(c.Storage.RootDir)
	c.Storage.DataDir = expand(c.Storage.DataDir)
	c.OIDC.resolve(c)
	c.NewAPI.resolve()
	if err := c.Ragflow.resolve(); err != nil {
		return c, err
	}
	if c.Auth.TokenTtlSec < 60 || c.Auth.RefreshTokenIdleTtlSec < 60 || c.Auth.SessionMaxTtlSec < 60 {
		return c, errors.New("invalid session lifetime")
	}
	c.Database.Filename = expand(c.Database.Filename)
	if c.Server.Port < 0 || c.Server.Port > 65535 {
		return c, errors.New("invalid server port")
	}
	return c, nil
}
