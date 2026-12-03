//go:build go1.25

package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

var sessionComponent = regexp.MustCompile("^[a-zA-Z0-9_-]{1,160}$")

func init() { sessionFiles = (*service).sessionStorage }

// Open each container independently so a linked sessions or children directory
// cannot redirect a review or deletion into a different conversation.
func openSessionDirectory(parent *os.Root, name string) (*os.Root, error) {
	info, err := parent.Lstat(name)
	if err != nil {
		return nil, err
	}
	if !info.IsDir() {
		return nil, errors.New("invalid session directory")
	}
	dir, err := parent.OpenRoot(name)
	if err != nil {
		return nil, err
	}
	opened, err := dir.Stat(".")
	if err != nil || !os.SameFile(info, opened) {
		dir.Close()
		return nil, errors.New("session directory changed")
	}
	return dir, nil
}

type sessionFileRequest struct {
	IDs     []string `json:"ids"`
	Stamp   string   `json:"stamp"`
	Timeout int      `json:"timeoutMs"`
	Session string   `json:"sessionId"`
	Parent  string   `json:"rootSessionId"`
}

func sessionFingerprint(ctx context.Context, profile *os.Root, q sessionFileRequest) (any, error) {
	hash := sha256.New()
	encoder := json.NewEncoder(hash)
	encoder.Encode(q.Stamp)
	var bytes int64
	sessions, err := openSessionDirectory(profile, "sessions")
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	if sessions != nil {
		defer sessions.Close()
	}
	for _, id := range q.IDs {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		encoder.Encode(id)
		if sessions == nil {
			encoder.Encode(nil)
			continue
		}
		dir, err := openSessionDirectory(sessions, id)
		if errors.Is(err, os.ErrNotExist) {
			encoder.Encode(nil)
			continue
		}
		if err != nil {
			return nil, err
		}
		count := 0
		deadline := time.Now().Add(5 * time.Second)
		err = fs.WalkDir(dir.FS(), ".", func(name string, entry fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if err := ctx.Err(); err != nil {
				return err
			}
			count++
			if count > 50000 || time.Now().After(deadline) {
				return errors.New("incomplete session scan")
			}
			if !entry.Type().IsRegular() {
				return nil
			}
			info, err := dir.Lstat(filepath.FromSlash(name))
			if err != nil {
				return err
			}
			if !info.Mode().IsRegular() {
				return errors.New("session file changed during scan")
			}
			inode, changed, err := sessionFileIdentity(dir, name, info)
			if err != nil {
				return err
			}
			bytes += info.Size()
			return encoder.Encode([]any{name, info.Size(), info.ModTime().UnixNano(), inode, changed})
		})
		dir.Close()
		if err != nil {
			return nil, err
		}
	}
	return map[string]any{"revision": fmt.Sprintf("hostd-%x", hash.Sum(nil)), "bytes": bytes}, nil
}

func removeSessionFiles(profile *os.Root, id, parent string) error {
	sessions, err := openSessionDirectory(profile, "sessions")
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer sessions.Close()
	if parent == id {
		return sessions.RemoveAll(id)
	}
	family, err := openSessionDirectory(sessions, parent)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer family.Close()
	children, err := openSessionDirectory(family, "children")
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer children.Close()
	return children.RemoveAll(id)
}

func (s *service) sessionStorage(w http.ResponseWriter, r *http.Request) {
	var q sessionFileRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<20))
	valid := func(id string) bool { return sessionComponent.MatchString(id) && filepath.IsLocal(id) }
	remove := r.PathValue("operation") == "remove"
	ok := decoder.Decode(&q) == nil && decoder.Decode(new(any)) == io.EOF
	if remove {
		ok = ok && valid(q.Session) && valid(q.Parent)
	} else {
		ok = ok && r.PathValue("operation") == "fingerprint" && len(q.IDs) > 0 && q.Timeout > 0 && q.Timeout <= 15000
		for _, id := range q.IDs {
			ok = ok && valid(id)
		}
	}
	if !ok {
		respond(w, 400, map[string]string{"code": "invalid_session_request"})
		return
	}
	if !s.beginUpdate(w) {
		return
	}
	defer s.endUpdate()
	http.NewResponseController(w).SetWriteDeadline(time.Time{})
	profile, err := os.OpenRoot(s.home)
	var result any = map[string]bool{"removed": true}
	if err == nil {
		defer profile.Close()
		if remove {
			err = removeSessionFiles(profile, q.Session, q.Parent)
		} else {
			ctx, cancel := context.WithTimeout(r.Context(), time.Duration(q.Timeout)*time.Millisecond)
			defer cancel()
			result, err = sessionFingerprint(ctx, profile, q)
		}
	}
	if err != nil {
		respond(w, 500, map[string]string{"code": "session_files_failed", "message": err.Error()})
		return
	}
	respond(w, 200, result)
}
