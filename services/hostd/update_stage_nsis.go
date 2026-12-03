package main

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

var windowsStageVersion = regexp.MustCompile(`^\d+\.\d+\.\d+$`)

func stageWindows(ctx context.Context, q stageQuery, inspect bool, extract extractInstaller) (stageResult, error) {
	if !windowsStageVersion.MatchString(q.Version) {
		return stageResult{}, errors.New("更新版本无效。")
	}
	versions := filepath.Join(q.Installed, "versions")
	target := filepath.Join(versions, q.Version)
	if !inspect && q.Asset.Stage != 1 {
		return stageResult{}, stageError{"full_installer_required", "此版本需要运行完整安装程序。点击安装并重启以继续。"}
	}
	id, err := os.ReadFile(filepath.Join(target, ".moss-prepared"))
	info, statErr := os.Stat(filepath.Join(target, "Moss.exe"))
	ready := err == nil && string(id) == q.ID && statErr == nil && info.Mode().IsRegular() && info.Size() > 0
	if inspect || ready {
		return stageResult{Prepared: ready}, nil
	}
	if extract == nil {
		return stageResult{}, errors.New("暂存需要桌面安装程序通道。")
	}
	staging, err := os.MkdirTemp(versions, ".stage-")
	if err != nil {
		code := "stage_failed"
		if os.IsPermission(err) {
			code = "full_installer_required"
		}
		return stageResult{}, stageError{code, "无法写入当前安装目录，可点击安装并重启，或从已下载位置运行完整安装包。"}
	}
	defer func() {
		for i := 0; i < 4; i++ {
			if os.RemoveAll(staging) == nil {
				return
			}
			time.Sleep(time.Duration(i+1) * 100 * time.Millisecond)
		}
	}()
	if err = os.WriteFile(filepath.Join(staging, ".moss-stage"), []byte(q.ID), 0600); err != nil {
		return stageResult{}, err
	}
	if err = extract(staging); err != nil {
		return stageResult{}, err
	}
	if err = ctx.Err(); err != nil {
		return stageResult{}, err
	}
	marker, err := os.ReadFile(filepath.Join(staging, "resources", "moss-layout-version"))
	if err != nil || string(marker) != q.Version {
		return stageResult{}, errors.New("安装包版本不匹配。")
	}
	if err = os.WriteFile(filepath.Join(staging, ".moss-prepared"), []byte(q.ID), 0600); err != nil {
		return stageResult{}, err
	}
	if err = os.Rename(staging, target); err != nil {
		return stageResult{}, err
	}
	return stageResult{Prepared: true}, nil
}
