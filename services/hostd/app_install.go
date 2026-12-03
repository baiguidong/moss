//go:build go1.25

package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"time"
)

const installJournal = "hostd/app-install-pending.json"

type installRequest struct {
	VersionMetadata  map[string]any `json:"versionMetadata,omitempty"`
	HasSourceArchive bool           `json:"hasSourceArchive,omitempty"`
	ID               string         `json:"requestId"`
	App              string         `json:"appId"`
	Op               string         `json:"operation"`
	Version          string         `json:"version"`
	ExpectedRevision int64          `json:"expectedRevision"`
	ExpectedVersion  string         `json:"expectedVersion"`
	Conditional      bool           `json:"conditionalRollback"`
	Entry            map[string]any `json:"entry,omitempty"`
}
type appPointer struct {
	Version  string `json:"version"`
	Revision int64  `json:"installationRevision"`
	Updated  int64  `json:"updatedAt"`
}
type installReceipt struct {
	FilesCommitted bool   `json:"filesCommitted,omitempty"`
	RequestID      string `json:"requestId"`
	Revision       int64  `json:"installationRevision"`
}
type installIntent struct {
	Request installRequest `json:"request"`
	Pointer appPointer     `json:"pointer"`
}
type appRegistry struct {
	Version int              `json:"version"`
	Apps    []map[string]any `json:"apps"`
}

func init() {
	applyAppInstall = (*service).appInstall
	recoverAppInstall = func(s *service) error {
		root, err := os.OpenRoot(s.home)
		if err != nil {
			return err
		}
		defer root.Close()
		return resumeInstall(root)
	}
}

func readInstallJSON(root *os.Root, name string, target any) error {
	data, err := root.ReadFile(name)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	return json.Unmarshal(data, target)
}
func writeInstallJSON(root *os.Root, name string, value any) error {
	data, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	temp := name + ".hostd.tmp"
	// Only the hostd process lock holder writes a transaction.
	if err = root.Remove(temp); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	f, err := root.OpenFile(temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return err
	}
	defer root.Remove(temp)
	_, err = f.Write(append(data, '\n'))
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return root.Rename(temp, name)
}
func installReceiptPath(app string) string {
	return filepath.Join("hostd", "app-install-receipts", app+".json")
}

func resumeInstall(root *os.Root) error {
	raw, err := root.ReadFile(installJournal)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	var i installIntent
	if err = json.Unmarshal(raw, &i); err != nil {
		return err
	}
	q := i.Request
	if !validInstall(q) {
		return errors.New("invalid pending App installation")
	}
	var receipt installReceipt
	if err = readInstallJSON(root, installReceiptPath(q.App), &receipt); err != nil {
		return err
	}
	if receipt.RequestID == q.ID {
		return finishInstall(root, q)
	}
	appDir := filepath.Join("apps", q.App)
	if err = checkInstallDirectory(root, q.App); err != nil {
		return err
	}
	revisions := map[string]int64{}
	if err = readInstallJSON(root, "app-installation-revisions.json", &revisions); err != nil {
		return err
	}
	if revisions == nil {
		revisions = map[string]int64{}
	}
	var registry appRegistry
	if err = readInstallJSON(root, "app-registry.json", &registry); err != nil {
		return err
	}
	if q.HasSourceArchive {
		archive := filepath.Join(appDir, "sources", q.Version+".tar.gz")
		if err := root.Rename(pendingAppSource(q), archive); err != nil {
			// Recovery can resume after the archive rename but before the receipt.
			if !errors.Is(err, os.ErrNotExist) {
				return err
			}
			if st, statErr := root.Lstat(archive); statErr != nil || !st.Mode().IsRegular() {
				return err
			}
		}
	}
	if q.VersionMetadata != nil {
		dir := filepath.Join(appDir, "version-metadata")
		if err := root.MkdirAll(dir, 0700); err != nil {
			return err
		}
		if err := writeInstallJSON(root, filepath.Join(dir, q.Version+".json"), q.VersionMetadata); err != nil {
			return err
		}
	}
	if q.Op != "refresh" {
		revisions[q.App] = i.Pointer.Revision
		if err = writeInstallJSON(root, "app-installation-revisions.json", revisions); err != nil {
			return err
		}
		if q.Op == "remove" {
			// Retire the original directory once. A retry must never recursively
			// remove a replacement installation that appeared after this rename.
			trash := filepath.Join("apps", ".retired-"+q.ID)
			if _, e := root.Lstat(trash); errors.Is(e, os.ErrNotExist) {
				if e = root.Rename(appDir, trash); e != nil && !errors.Is(e, os.ErrNotExist) {
					return e
				}
			} else if e != nil {
				return e
			}
		} else if err = writeInstallJSON(root, filepath.Join(appDir, "current.json"), i.Pointer); err != nil {
			return err
		}
	}
	apps := make([]map[string]any, 0, len(registry.Apps)+1)
	for _, entry := range registry.Apps {
		if entry["id"] != q.App {
			apps = append(apps, entry)
		}
	}
	if q.Op != "remove" {
		apps = append(apps, q.Entry)
	}
	timestamp := func(row map[string]any) float64 { at, _ := row["updatedAt"].(float64); return at }
	sort.SliceStable(apps, func(i, j int) bool { return timestamp(apps[i]) > timestamp(apps[j]) })
	if err = writeInstallJSON(root, "app-registry.json", appRegistry{2, apps}); err != nil {
		return err
	}
	if err = root.MkdirAll("hostd/app-install-receipts", 0700); err != nil {
		return err
	}
	if err = writeInstallJSON(root, installReceiptPath(q.App), installReceipt{RequestID: q.ID, Revision: i.Pointer.Revision, FilesCommitted: q.VersionMetadata != nil || q.HasSourceArchive}); err != nil {
		return err
	}
	return finishInstall(root, q)
}

func finishInstall(root *os.Root, q installRequest) error {
	if q.Op == "remove" {
		if err := root.RemoveAll(filepath.Join("apps", ".retired-"+q.ID)); err != nil {
			return err
		}
	}
	return root.Remove(installJournal)
}

func checkInstallDirectory(root *os.Root, app string) error {
	appDir := filepath.Join("apps", app)
	// Reject redirected installation roots, even if a link points to another
	// directory within the same profile.
	for _, name := range []string{"apps", appDir} {
		info, e := root.Lstat(name)
		if e != nil && !errors.Is(e, os.ErrNotExist) {
			return e
		}
		if e == nil && !info.IsDir() {
			return errors.New("linked or invalid App installation directory")
		}
	}
	return nil
}

func pendingAppSource(q installRequest) string {
	return filepath.Join("apps", q.App, "sources", ".pending-"+q.ID+".tar.gz")
}

func validInstall(q installRequest) bool {
	if (q.VersionMetadata != nil || q.HasSourceArchive) && q.Op != "activate" {
		return false
	}
	if !leaseIDPattern.MatchString(q.ID) || !appIDPattern.MatchString(q.App) || !filepath.IsLocal(q.App) || q.ExpectedRevision < 0 {
		return false
	}
	switch q.Op {
	case "remove":
		return q.Version == "" && q.Entry == nil
	case "activate", "refresh":
		return fullVersion(q.Version) != "" && filepath.Base(q.Version) == q.Version && q.Entry["id"] == q.App && q.Entry["currentVersion"] == q.Version
	default:
		return false
	}
}
func (s *service) appInstall(w http.ResponseWriter, r *http.Request) {
	var q installRequest
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<20))
	if dec.Decode(&q) != nil || dec.Decode(new(any)) != io.EOF || !validInstall(q) {
		respond(w, 400, map[string]string{"code": "invalid_app_installation"})
		return
	}
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	s.installMu.Lock()
	defer s.installMu.Unlock()
	http.NewResponseController(w).SetWriteDeadline(time.Time{})
	failure := func(err error) {
		respond(w, 500, map[string]string{"code": "app_install_failed", "message": err.Error()})
	}
	root, err := os.OpenRoot(s.home)
	if err != nil {
		failure(err)
		return
	}
	defer root.Close()
	if err = resumeInstall(root); err != nil {
		failure(err)
		return
	}
	var receipt installReceipt
	if err = readInstallJSON(root, installReceiptPath(q.App), &receipt); err != nil {
		failure(err)
		return
	}
	if receipt.RequestID == q.ID {
		respond(w, 200, receipt)
		return
	}
	revs := map[string]int64{}
	var current appPointer
	if err = readInstallJSON(root, "app-installation-revisions.json", &revs); err != nil {
		failure(err)
		return
	}
	if err = readInstallJSON(root, filepath.Join("apps", q.App, "current.json"), &current); err != nil {
		failure(err)
		return
	}
	revision := revs[q.App]
	conflict := revision != q.ExpectedRevision || current.Version != q.ExpectedVersion || (q.Op == "refresh" && q.Version != current.Version)
	if q.Conditional {
		var reg appRegistry
		if err = readInstallJSON(root, "app-registry.json", &reg); err != nil {
			failure(err)
			return
		}
		published := false
		for _, row := range reg.Apps {
			if row["id"] == q.App && row["currentVersion"] == current.Version {
				published = true
				break
			}
		}
		conflict = conflict || !published || current.Revision != revision
	}
	if conflict {
		respond(w, 409, map[string]string{"code": "MOSS_APP_INSTALLATION_CHANGED", "message": "App installation changed before commit"})
		return
	}
	if err = checkInstallDirectory(root, q.App); err != nil {
		failure(err)
		return
	}
	if q.Op != "remove" {
		var manifest struct {
			ID      string
			Version string
		}
		if err = readInstallJSON(root, filepath.Join("apps", q.App, "versions", q.Version, "app.moss.json"), &manifest); err != nil || manifest.ID != q.App || manifest.Version != q.Version {
			respond(w, 409, map[string]string{"code": "app_version_changed"})
			return
		}
	}
	if q.Op != "refresh" {
		revision++
	}
	if q.HasSourceArchive {
		// Claim the completed temporary archive before recording the intent.
		// A disconnected Core can safely clean its own staging filename.
		staged := filepath.Join("apps", q.App, "sources", "."+q.ID+".tar.gz")
		info, err := root.Lstat(staged)
		if err != nil || !info.Mode().IsRegular() {
			respond(w, 409, map[string]string{"code": "app_source_changed"})
			return
		}
		if err := root.Rename(staged, pendingAppSource(q)); err != nil {
			failure(err)
			return
		}
	}
	if err = writeInstallJSON(root, installJournal, installIntent{q, appPointer{q.Version, revision, time.Now().UnixMilli()}}); err != nil {
		if q.HasSourceArchive {
			_ = root.Remove(pendingAppSource(q))
		}
		failure(err)
		return
	}
	if err = resumeInstall(root); err != nil {
		failure(err)
		return
	}
	respond(w, 200, installReceipt{RequestID: q.ID, Revision: revision, FilesCommitted: q.VersionMetadata != nil || q.HasSourceArchive})
}
