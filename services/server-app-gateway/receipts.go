package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

var auditIDPattern = regexp.MustCompile(`^[a-zA-Z0-9-]{1,64}$`)

type receipt struct {
	AuditID string `json:"auditId"`
	Outcome string `json:"outcome"`
}

// The initial unknown receipt is durable before dispatch. After a crash it
// describes the uncertainty without retrying the original business operation.
func (g *gateway) saveReceipt(r receipt) error {
	if g.receipts == "" {
		return nil
	}
	if !auditIDPattern.MatchString(r.AuditID) {
		return errors.New("invalid audit id")
	}
	file, err := os.CreateTemp(g.receipts, ".receipt-")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	if err = json.NewEncoder(file).Encode(r); err == nil {
		err = file.Sync()
	}
	closeErr := file.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if err = os.Rename(file.Name(), filepath.Join(g.receipts, r.AuditID+".json")); err != nil {
		return err
	}
	dir, err := os.Open(g.receipts)
	if err != nil {
		return err
	}
	defer dir.Close()
	return dir.Sync()
}
func (g *gateway) deliver(r receipt) bool {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if g.controlRequest(ctx, "finish", r, nil) != 200 {
		return false
	}
	if g.receipts != "" {
		if err := os.Remove(filepath.Join(g.receipts, r.AuditID+".json")); err != nil && !os.IsNotExist(err) {
			return false
		}
	}
	return true
}
func (g *gateway) recoverReceipts() {
	entries, err := os.ReadDir(g.receipts)
	if err != nil {
		log.Print("cannot read audit receipts")
		return
	}
	for _, file := range entries {
		if filepath.Ext(file.Name()) != ".json" {
			continue
		}
		info, err := file.Info()
		if err != nil || time.Since(info.ModTime()) < 2*time.Minute {
			continue
		}
		data, err := os.ReadFile(filepath.Join(g.receipts, file.Name()))
		var r receipt
		if err == nil && json.Unmarshal(data, &r) == nil && file.Name() == r.AuditID+".json" && auditIDPattern.MatchString(r.AuditID) {
			g.deliver(r)
		}
	}
}
