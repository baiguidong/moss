package main

import (
	"os"
	"path/filepath"
)

func init() {
	currentInstall = func() string {
		exe, err := os.Executable()
		if err != nil {
			return ""
		}
		// <root>/versions/<version>/resources/hostd/moss-hostd.exe
		versions := filepath.Clean(filepath.Join(filepath.Dir(exe), "../../.."))
		if filepath.Base(versions) != "versions" {
			return ""
		}
		return filepath.Dir(versions)
	}
	platformStage = stageWindows
}
