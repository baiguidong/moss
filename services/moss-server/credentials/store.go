package credentials

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"syscall"
	"time"
)

type Store struct{ Root, Home string }
type values map[string]map[string]string

func privatePath(path string, dir bool) error {
	st, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if st.Mode()&os.ModeSymlink != 0 || (dir && !st.IsDir()) || (!dir && !st.Mode().IsRegular()) {
		return errors.New("invalid credential file type")
	}
	if info, ok := st.Sys().(*syscall.Stat_t); !ok || int(info.Uid) != os.Getuid() {
		return errors.New("invalid credential file owner")
	}
	mode := os.FileMode(0600)
	if dir {
		mode = 0700
	}
	if st.Mode().Perm() != mode {
		return os.Chmod(path, mode)
	}
	return nil
}
func readPrivate(path string) ([]byte, error) {
	if err := privatePath(filepath.Dir(path), true); err != nil {
		return nil, err
	}
	if err := privatePath(path, false); err != nil {
		return nil, err
	}
	return os.ReadFile(path)
}
func ensureDirectory(dir string) error {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	return privatePath(dir, true)
}
func writePrivate(path string, data []byte) error {
	dir := filepath.Dir(path)
	if err := ensureDirectory(dir); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, ".credential-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), path)
}
func locked(path string, fn func() error) error {
	if err := ensureDirectory(filepath.Dir(path)); err != nil {
		return err
	}
	lockPath := path + ".lock"
	deadline := time.Now().Add(5 * time.Second)
	for {
		f, err := os.OpenFile(lockPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err == nil {
			defer f.Close()
			defer os.Remove(lockPath)
			if _, err = f.WriteString(strconv.Itoa(os.Getpid()) + "\n"); err != nil {
				return err
			}
			return fn()
		}
		if !errors.Is(err, os.ErrExist) {
			return err
		}
		st, err := os.Lstat(lockPath)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			return err
		}
		if time.Since(st.ModTime()) > 30*time.Second {
			if err := os.Remove(lockPath); err != nil && !errors.Is(err, os.ErrNotExist) {
				return err
			}
			continue
		}
		if time.Now().After(deadline) {
			return errors.New("credential store is busy")
		}
		time.Sleep(25 * time.Millisecond)
	}
}

func (s Store) masterKey(h *header, id, sc string) ([]byte, error) {
	root, err := filepath.Abs(s.Root)
	if err != nil {
		return nil, err
	}
	hash := sha256.Sum256([]byte(root))
	primary := filepath.Join(root, "credentials", ".master.key")
	backup := filepath.Join(s.Home, ".moss-credential-key-backup", hex.EncodeToString(hash[:8])+".key")
	var selected []byte
	err = locked(primary, func() error {
		paths := []string{primary, backup}
		copies := make([][]byte, 2)
		exists := false
		for i, path := range paths {
			candidate, err := readPrivate(path)
			if errors.Is(err, os.ErrNotExist) {
				continue
			}
			if err != nil {
				return err
			}
			exists = true
			copies[i] = candidate
			if len(candidate) != 32 {
				continue
			}
			if h != nil {
				if _, err := fieldCipher(candidate, *h, id, sc); err != nil {
					continue
				}
			}
			if selected != nil && !bytes.Equal(selected, candidate) {
				return errors.New("conflicting master keys")
			}
			selected = candidate
		}
		if selected == nil {
			if exists || h != nil {
				return errors.New("no matching credential master key")
			}
			selected = make([]byte, 32)
			rand.Read(selected)
		}
		for i, path := range paths {
			if !bytes.Equal(copies[i], selected) {
				if err := writePrivate(path, selected); err != nil {
					return err
				}
			}
		}
		return nil
	})
	return selected, err
}

func (s Store) load() (values, *header, []byte, error) {
	plain := values{}
	for _, format := range []struct{ name, id, scope string }{{"server-secrets.json", identity, scope}, {"app-secrets.json", "moss-server-app-credentials", "app-instance-secrets"}} {
		raw, err := readPrivate(filepath.Join(s.Root, "credentials", format.name))
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, nil, nil, err
		}
		var doc document
		if err = json.Unmarshal(raw, &doc); err != nil {
			return nil, nil, nil, err
		}
		if doc.Version != 1 || doc.Values == nil {
			return nil, nil, nil, errors.New("unsupported server credential file")
		}
		key, err := s.masterKey(&doc.Encryption, format.id, format.scope)
		if err != nil {
			return nil, nil, nil, err
		}
		aead, err := fieldCipher(key, doc.Encryption, format.id, format.scope)
		if err != nil {
			return nil, nil, nil, err
		}
		for record, fields := range doc.Values {
			plain[record] = map[string]string{}
			for field, item := range fields {
				value, err := openField(aead, item, StringArray(format.id, format.scope, StringArray(record, field)))
				if err != nil {
					return nil, nil, nil, fmt.Errorf("credential authentication failed: %w", err)
				}
				plain[record][field] = value
			}
		}
		if format.id != identity {
			return plain, nil, key, nil
		}
		return plain, &doc.Encryption, key, nil
	}
	return plain, nil, nil, nil
}

func (s Store) Get(namespace, record string) (map[string]string, error) {
	all, _, _, err := s.load()
	if err != nil {
		return nil, err
	}
	return all[namespace+"/"+record], nil
}

// Update serializes read-modify-write with the existing Node store, including CLI invocations.
func (s Store) Update(namespace, record string, change func(map[string]string) map[string]string) error {
	path := filepath.Join(s.Root, "credentials", "server-secrets.json")
	return locked(path, func() error {
		all, h, key, err := s.load()
		if err != nil {
			return err
		}
		if key == nil {
			key, err = s.masterKey(nil, identity, scope)
			if err != nil {
				return err
			}
		}
		if h == nil {
			fresh := newHeader(key, identity)
			h = &fresh
		}
		aead, err := fieldCipher(key, *h, identity, scope)
		if err != nil {
			return err
		}
		which := namespace + "/" + record
		if next := change(all[which]); next != nil {
			all[which] = next
		} else {
			delete(all, which)
		}
		doc := document{1, *h, map[string]map[string]envelope{}}
		for id, fields := range all {
			encrypted := map[string]envelope{}
			for field, value := range fields {
				encrypted[field] = seal(aead, value, StringArray(identity, scope, StringArray(id, field)))
			}
			doc.Values[id] = encrypted
		}
		data, err := json.MarshalIndent(doc, "", "  ")
		if err != nil {
			return err
		}
		return writePrivate(path, append(data, '\n'))
	})
}
