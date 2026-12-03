//go:build go1.25

package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

type packageStageRequest struct {
	ID      string `json:"id"`
	App     string `json:"appId"`
	Version string `json:"version"`
	Source  string `json:"source"`
}

func init() { prepareAppPackage = (*service).stageAppPackage }

var cloneStageFile func(*os.File, *os.Root, string) bool

func copyAppFiles(ctx context.Context, source, dest *os.Root) error {
	return fs.WalkDir(source.FS(), ".", func(name string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		if name == "." {
			return nil
		}
		local := filepath.FromSlash(name)
		info, err := source.Lstat(local)
		if err != nil {
			return err
		}
		if info.IsDir() {
			return dest.Mkdir(local, 0700)
		}
		if !info.Mode().IsRegular() {
			return errors.New("unsupported filesystem entry in App package: " + name)
		}
		in, err := source.Open(local)
		if err != nil {
			return err
		}
		defer in.Close()
		opened, err := in.Stat()
		if err != nil || !os.SameFile(opened, info) {
			return errors.New("App package changed during staging")
		}
		if cloneStageFile != nil && cloneStageFile(in, dest, local) {
			return nil
		}
		out, err := dest.OpenFile(local, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			return err
		}
		_, err = io.Copy(out, in)
		if err == nil {
			err = out.Chmod(info.Mode().Perm())
		}
		closeErr := out.Close()
		if err != nil {
			return err
		}
		return closeErr
	})
}

func (s *service) stageAppPackage(w http.ResponseWriter, r *http.Request) {
	var q packageStageRequest
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32768))
	op := r.PathValue("operation")
	if dec.Decode(&q) != nil || dec.Decode(new(any)) != io.EOF || !leaseIDPattern.MatchString(q.ID) || !appIDPattern.MatchString(q.App) ||
		!filepath.IsLocal(q.App) || fullVersion(q.Version) == "" || filepath.Base(q.Version) != q.Version ||
		(op != "copy" && op != "publish") || (op == "copy" && !filepath.IsAbs(q.Source)) {
		respond(w, 400, map[string]string{"code": "invalid_package_stage"})
		return
	}
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	http.NewResponseController(w).SetWriteDeadline(time.Time{})
	root, err := os.OpenRoot(s.home)
	if err == nil {
		defer root.Close()
		err = stagePackageFiles(r.Context(), root, op, q)
	}
	if err != nil {
		respond(w, 409, map[string]string{"code": "package_stage_failed", "message": err.Error()})
		return
	}
	respond(w, 200, map[string]bool{"staged": true})
}

func stagePackageFiles(ctx context.Context, root *os.Root, op string, q packageStageRequest) error {
	if err := checkInstallDirectory(root, q.App); err != nil {
		return err
	}
	app := filepath.Join("apps", q.App)
	stage := filepath.Join(app, ".staging", q.ID)
	if op == "publish" {
		var manifest struct{ ID, Version string }
		if err := readInstallJSON(root, filepath.Join(stage, "app.moss.json"), &manifest); err != nil {
			return err
		}
		if manifest.ID != q.App || manifest.Version != q.Version {
			return errors.New("staged App identity changed")
		}
		dest := filepath.Join(app, "versions", q.Version)
		if err := root.MkdirAll(filepath.Dir(dest), 0700); err != nil {
			return err
		}
		if _, err := root.Lstat(dest); !errors.Is(err, os.ErrNotExist) {
			return errors.New("App version already exists or is inaccessible")
		}
		return root.Rename(stage, dest)
	}
	source, err := os.OpenRoot(q.Source)
	if err != nil {
		return err
	}
	defer source.Close()
	if err := root.MkdirAll(filepath.Dir(stage), 0700); err != nil {
		return err
	}
	sourcePath, err := filepath.EvalSymlinks(q.Source)
	if err != nil {
		return err
	}
	stageParent, err := filepath.EvalSymlinks(filepath.Join(root.Name(), filepath.Dir(stage)))
	if err != nil {
		return err
	}
	if sameInstallation(sourcePath, stageParent) || inDirectory(sourcePath, stageParent) {
		return errors.New("cannot stage an App inside its source")
	}
	if err := root.Mkdir(stage, 0700); err != nil {
		return err
	}
	dest, err := root.OpenRoot(stage)
	if err != nil {
		return err
	}
	defer dest.Close()
	return copyAppFiles(ctx, source, dest)
}
