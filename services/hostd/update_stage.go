package main

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

// Both platform adapters return the durable state understood by the existing
// launcher. The launcher alone performs the version switch.
type stageQuery struct {
	Installed string      `json:"installed"`
	UserData  string      `json:"userData"`
	Package   string      `json:"package"`
	ID        string      `json:"id"`
	Version   string      `json:"version"`
	Asset     updateAsset `json:"asset"`
}
type stageReceipt struct {
	Directory string `json:"directory"`
	ID        string `json:"id"`
	Inode     string `json:"inode"`
	CDHash    string `json:"cdhash,omitempty"`
}
type stageResult struct {
	Prepared bool          `json:"prepared"`
	Receipt  *stageReceipt `json:"receipt,omitempty"`
}
type stageError struct{ code, message string }

func (e stageError) Error() string { return e.message }

type extractInstaller func(string) error

var platformStage func(context.Context, stageQuery, bool, extractInstaller) (stageResult, error)
var currentInstall func() string

func sameInstallation(a, b string) bool {
	if !filepath.IsAbs(a) || !filepath.IsAbs(b) {
		return false
	}
	x, err := os.Stat(a)
	if err != nil {
		return false
	}
	y, err := os.Stat(b)
	return err == nil && os.SameFile(x, y)
}

func (s *service) stageUpdate(w http.ResponseWriter, r *http.Request) {
	if platformStage == nil {
		respond(w, 501, map[string]string{"code": "unsupported_platform"})
		return
	}
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	ctl := http.NewResponseController(w)
	bridge := r.Header.Get("Content-Type") == "application/x-ndjson"
	if bridge {
		if err := ctl.EnableFullDuplex(); err != nil {
			respond(w, 500, map[string]string{"code": "duplex_unavailable"})
			return
		}
	}
	ctl.SetReadDeadline(time.Now().Add(10 * time.Second))
	reader := bufio.NewReaderSize(r.Body, 32768)
	var data []byte
	var err error
	if bridge {
		data, err = reader.ReadSlice('\n')
	} else {
		data, err = io.ReadAll(io.LimitReader(reader, 32769))
	}
	var q stageQuery
	if err != nil || len(data) > 32768 || json.Unmarshal(data, &q) != nil || !digestPattern.MatchString(q.ID) || fullVersion(q.Version) == "" || !filepath.IsAbs(q.Installed) {
		respond(w, 400, map[string]string{"code": "invalid_stage"})
		return
	}
	if !sameInstallation(q.Installed, currentInstall()) {
		respond(w, 409, map[string]string{"code": "stage_install_mismatch"})
		return
	}
	ctl.SetReadDeadline(time.Time{})
	ctl.SetWriteDeadline(time.Time{})
	inspect := r.URL.Path == "/v1/updates/stage/prepared"
	var extract extractInstaller
	if bridge {
		w.Header().Set("Content-Type", "application/x-ndjson")
		w.Header().Set("Cache-Control", "no-store")
		extract = func(directory string) error {
			if err := json.NewEncoder(w).Encode(map[string]string{"extractTo": directory}); err != nil {
				return err
			}
			if err := ctl.Flush(); err != nil {
				return err
			}
			ctl.SetReadDeadline(time.Now().Add(11 * time.Minute))
			line, err := reader.ReadSlice('\n')
			if err != nil {
				return err
			}
			var reply struct {
				Extracted bool `json:"extracted"`
			}
			if json.Unmarshal(line, &reply) != nil || !reply.Extracted {
				return errors.New("安装包解压失败。")
			}
			return nil
		}
	}
	s.stageMu.Lock()
	defer s.stageMu.Unlock()
	if r.Context().Err() != nil {
		return
	}
	result, err := platformStage(r.Context(), q, inspect, extract)
	if err != nil {
		code := "stage_failed"
		var failure stageError
		if errors.As(err, &failure) {
			code = failure.code
		}
		body := map[string]string{"code": code, "message": err.Error()}
		if bridge {
			json.NewEncoder(w).Encode(body)
			ctl.Flush()
		} else {
			respond(w, 422, body)
		}
		return
	}
	if bridge {
		json.NewEncoder(w).Encode(map[string]any{"result": result})
		ctl.Flush()
	} else {
		respond(w, 200, result)
	}
}
