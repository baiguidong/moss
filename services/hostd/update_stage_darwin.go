package main

import (
	"archive/zip"
	"context"
	"crypto/rand"
	"crypto/sha512"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"syscall"

	"golang.org/x/sys/unix"
)

var stageDirectoryPattern = regexp.MustCompile(`^\.moss-update-[A-Za-z0-9]{6}$`)
var cdhashPattern = regexp.MustCompile(`(?m)^CDHash=([a-f0-9]+)$`)
var requirementPattern = regexp.MustCompile(`(?m)^designated => (.+)$`)

func init() {
	currentInstall = func() string {
		exe, err := os.Executable()
		if err != nil {
			return ""
		}
		root := filepath.Clean(filepath.Join(filepath.Dir(exe), "../../.."))
		if filepath.Ext(root) != ".app" {
			return ""
		}
		return root
	}
	platformStage = stageMac
}

func loadMacReceipt(installed, marker string) *stageReceipt {
	b, err := os.ReadFile(marker)
	var saved stageReceipt
	if err != nil || json.Unmarshal(b, &saved) != nil || filepath.Dir(saved.Directory) != filepath.Dir(installed) || !stageDirectoryPattern.MatchString(filepath.Base(saved.Directory)) {
		return nil
	}
	st, err := os.Lstat(saved.Directory)
	if err != nil || !st.IsDir() || int(st.Sys().(*syscall.Stat_t).Uid) != os.Getuid() || st.Mode().Perm()&0077 != 0 {
		return nil
	}
	return &saved
}

func saveMacReceipt(marker string, receipt *stageReceipt) error {
	f, err := os.CreateTemp(filepath.Dir(marker), ".mac-update-stage-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(receipt)
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), marker)
}

func stageCommand(ctx context.Context, cmd string, args ...string) (string, error) {
	output, err := exec.CommandContext(ctx, cmd, args...).CombinedOutput()
	if err != nil {
		return "", fmt.Errorf("%s: %w: %s", filepath.Base(cmd), err, strings.TrimSpace(string(output)))
	}
	return strings.TrimSpace(string(output)), nil
}

func validateMacStage(ctx context.Context, installed, dir, version string) (string, error) {
	next := filepath.Join(dir, "Moss.app")
	st, err := os.Lstat(next)
	if err != nil || !st.IsDir() {
		return "", errors.New("更新包缺少 Moss.app。")
	}
	for _, field := range [][2]string{{"CFBundleIdentifier", "com.moss.ai"}, {"CFBundleShortVersionString", version}, {"CFBundleExecutable", "Moss"}} {
		value, err := stageCommand(ctx, "/usr/bin/plutil", "-extract", field[0], "raw", "-o", "-", filepath.Join(next, "Contents/Info.plist"))
		if err != nil {
			return "", err
		}
		if value != field[1] {
			return "", errors.New("更新包的应用标识或版本不匹配。")
		}
	}
	sig, err := stageCommand(ctx, "/usr/bin/codesign", "-dvv", installed)
	if err != nil {
		return "", err
	}
	requirement := `identifier "com.moss.ai"`
	if !strings.Contains("\n"+sig+"\n", "\nSignature=adhoc\n") {
		designated, err := stageCommand(ctx, "/usr/bin/codesign", "-dr", "-", installed)
		if err != nil {
			return "", err
		}
		m := requirementPattern.FindStringSubmatch(designated)
		if m == nil {
			return "", errors.New("无法验证当前应用的签名身份。")
		}
		requirement = m[1]
	}
	if _, err = stageCommand(ctx, "/usr/bin/codesign", "--verify", "--deep", "--strict", "-R="+requirement, next); err != nil {
		return "", err
	}
	if _, err = stageCommand(ctx, filepath.Join(installed, "Contents/Helpers/MossUpdate"), "--verify-architecture", next); err != nil {
		return "", err
	}
	details, err := stageCommand(ctx, "/usr/bin/codesign", "-dvvv", next)
	if err != nil {
		return "", err
	}
	hash := cdhashPattern.FindStringSubmatch(details)
	if hash == nil {
		return "", errors.New("无法读取更新包签名摘要。")
	}
	return hash[1], nil
}

func snapshotMacUpdate(q stageQuery, dest string) error {
	src, info, err := openUpdateFile(q.Package)
	if err != nil {
		return err
	}
	defer src.Close()
	if info.Size() != q.Asset.Size {
		return errors.New("安装包已丢失或大小不匹配，请重新下载。")
	}
	h := sha512.New()
	if err = unix.Clonefile(q.Package, dest, unix.CLONE_NOFOLLOW); err == nil {
		clone, _, err := openUpdateFile(dest)
		if err != nil {
			return err
		}
		defer clone.Close()
		if _, err = io.Copy(h, clone); err != nil {
			return err
		}
	} else {
		f, err := os.OpenFile(dest, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			return err
		}
		_, err = io.Copy(io.MultiWriter(f, h), src)
		closeErr := f.Close()
		if err != nil {
			return err
		}
		if closeErr != nil {
			return closeErr
		}
	}
	if base64.StdEncoding.EncodeToString(h.Sum(nil)) != q.Asset.SHA {
		return errors.New("安装包校验失败，请重新下载。")
	}
	return nil
}

func unpackMacUpdate(ctx context.Context, snapshot, dir string) error {
	z, err := zip.OpenReader(snapshot)
	if err != nil {
		return err
	}
	defer z.Close()
	var space unix.Statfs_t
	if err = unix.Statfs(dir, &space); err != nil {
		return err
	}
	remaining := space.Bavail * uint64(space.Bsize)
	links := make(map[string]bool)
	for _, entry := range z.File {
		name := filepath.Clean(entry.Name)
		if !filepath.IsLocal(entry.Name) || strings.Contains("/"+entry.Name+"/", "/../") || strings.EqualFold(name, "update.zip") {
			return errors.New("更新包中的路径无效。")
		}
		if entry.Mode()&os.ModeSymlink != 0 {
			links[strings.ToLower(name)] = true
		}
		if entry.UncompressedSize64 > remaining {
			return errors.New("安装目录的可用磁盘空间不足，请释放空间后重试。")
		}
		remaining -= entry.UncompressedSize64
	}
	for _, entry := range z.File {
		for parent := filepath.Dir(entry.Name); parent != "."; parent = filepath.Dir(parent) {
			if links[strings.ToLower(parent)] {
				return errors.New("更新包路径经过符号链接。")
			}
		}
	}
	_, err = stageCommand(ctx, "/usr/bin/ditto", "-x", "-k", snapshot, dir)
	return err
}

func stageMac(ctx context.Context, q stageQuery, inspect bool, _ extractInstaller) (stageResult, error) {
	if !filepath.IsAbs(q.UserData) {
		return stageResult{}, errors.New("更新目录无效。")
	}
	marker := filepath.Join(q.UserData, "mac-update-stage.json")
	old := loadMacReceipt(q.Installed, marker)
	if !inspect && (filepath.Ext(q.Installed) != ".app" || strings.Contains(q.Installed, "/AppTranslocation/")) {
		return stageResult{}, errors.New("请从可写的“应用程序”目录启动 Moss，再更新。")
	}
	info, err := os.Lstat(q.Installed)
	if err != nil || !info.IsDir() {
		return stageResult{}, errors.New("无法识别当前安装位置。")
	}
	inode := strconv.FormatUint(info.Sys().(*syscall.Stat_t).Ino, 10)
	if old != nil && old.ID == q.ID && old.Inode == inode && old.CDHash != "" {
		hash, err := validateMacStage(ctx, q.Installed, old.Directory, q.Version)
		if err == nil && hash == old.CDHash {
			return stageResult{true, old}, nil
		}
		if inspect && err != nil {
			return stageResult{}, err
		}
	}
	if inspect {
		return stageResult{}, nil
	}
	if !filepath.IsAbs(q.Package) || filepath.Base(q.Asset.Name) != q.Asset.Name || q.Package != filepath.Join(q.UserData, "updates", q.ID, q.Asset.Name) || q.Asset.Size <= 0 || !sha512Pattern.MatchString(q.Asset.SHA) {
		return stageResult{}, errors.New("更新包路径或校验信息无效。")
	}
	if old != nil {
		if err = os.RemoveAll(old.Directory); err != nil {
			return stageResult{}, err
		}
	}
	if err = os.Remove(marker); err != nil && !os.IsNotExist(err) {
		return stageResult{}, err
	}
	// Older desktop versions accept exactly six alphanumeric suffix characters.
	var nonce [3]byte
	var dir string
	for {
		if _, err = rand.Read(nonce[:]); err != nil {
			return stageResult{}, err
		}
		dir = filepath.Join(filepath.Dir(q.Installed), ".moss-update-"+hex.EncodeToString(nonce[:]))
		err = os.Mkdir(dir, 0700)
		if !os.IsExist(err) {
			break
		}
	}
	if err != nil {
		return stageResult{}, errors.New("无法写入当前安装目录，请从可写的“应用程序”目录启动 Moss。")
	}
	saved := &stageReceipt{Directory: dir, Inode: inode, ID: q.ID}
	defer func() {
		if saved.CDHash == "" {
			os.RemoveAll(dir)
			os.Remove(marker)
		}
	}()
	if err = saveMacReceipt(marker, saved); err != nil {
		return stageResult{}, err
	}
	snapshot := filepath.Join(dir, "update.zip")
	if err = snapshotMacUpdate(q, snapshot); err != nil {
		return stageResult{}, err
	}
	if err = unpackMacUpdate(ctx, snapshot, dir); err != nil {
		return stageResult{}, err
	}
	if err = os.Remove(snapshot); err != nil {
		return stageResult{}, err
	}
	hash, err := validateMacStage(ctx, q.Installed, dir, q.Version)
	if err != nil {
		return stageResult{}, stageError{"INVALID_UPDATE_BUNDLE", "更新包的签名、版本或架构验证失败，请重新获取更新。"}
	}
	saved.CDHash = hash
	if err = saveMacReceipt(marker, saved); err != nil {
		saved.CDHash = ""
		return stageResult{}, err
	}
	return stageResult{true, saved}, nil
}
