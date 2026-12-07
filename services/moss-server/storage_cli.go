package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"

	"moss/server/credentials"
)

func storageCredentials(ctx context.Context, c config, command string, input io.Reader, output io.Writer) error {
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	store := credentials.Store{Root: c.Storage.RootDir, Home: home}
	switch command {
	case "probe", "verify-target":
		return storageCheck(ctx, c, store, command, output)
	case "set-credentials":
		raw, err := io.ReadAll(io.LimitReader(input, 16385))
		if err != nil {
			return err
		}
		if len(raw) > 16384 {
			return errors.New("Credential input too large")
		}
		var v struct {
			AccessKeyID     string
			SecretAccessKey string
		}
		if json.Unmarshal(raw, &v) != nil || v.AccessKeyID == "" || v.SecretAccessKey == "" {
			return errors.New("Expected accessKeyId and secretAccessKey on stdin")
		}
		return store.Update("cloud-storage", "s3", func(old map[string]string) map[string]string {
			return map[string]string{"accessKeyId": v.AccessKeyID, "secretAccessKey": v.SecretAccessKey}
		})
	case "init-credentials":
		if !c.CloudStorage.Enabled || c.CloudStorage.Endpoint != "http://silo:9000" {
			return errors.New("Bundled Silo is not configured")
		}
		vals, err := store.Get("cloud-storage", "s3")
		if err != nil {
			return err
		}
		if vals["accessKeyId"] == "" || vals["secretAccessKey"] == "" {
			err = store.Update("cloud-storage", "s3", func(current map[string]string) map[string]string {
				vals = current
				if vals["accessKeyId"] != "" && vals["secretAccessKey"] != "" {
					return vals
				}
				id := make([]byte, 10)
				secret := make([]byte, 32)
				rand.Read(id)
				rand.Read(secret)
				vals = map[string]string{"accessKeyId": "moss" + hex.EncodeToString(id), "secretAccessKey": hex.EncodeToString(secret)}
				return vals
			})
			if err != nil {
				return err
			}
		}
		if strings.ContainsAny(vals["accessKeyId"]+vals["secretAccessKey"], "\r\n") {
			return errors.New("Invalid Silo credentials")
		}
		_, err = fmt.Fprintf(output, "%s\n%s\n", vals["accessKeyId"], vals["secretAccessKey"])
		return err
	default:
		return errors.New("Expected cloud-storage init-credentials, set-credentials, probe or verify-target")
	}
}
