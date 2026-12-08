package main

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"database/sql"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"math/big"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"

	_ "modernc.org/sqlite"
)

type gateway struct {
	db                               *sql.DB
	instance, origin, auth, renderer string
	cert                             tls.Certificate
	publicCert                       string
	ctx                              context.Context
	mu                               sync.Mutex
	mobileLocks                      [64]sync.Mutex
	sessions                         map[string]*session
	pending                          map[string]oidcLogin
	attempts                         map[string]limit
}

func env(key, fallback string) string {
	if s := os.Getenv(key); s != "" {
		return s
	}
	return fallback
}
func randomID(size int) string {
	b := make([]byte, size)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(b)
}
func stateDir() string { return env("MOSS_CLOUD_STATE", "/state") }
func writeAtomic(name string, b []byte, mode os.FileMode) error {
	f, err := os.CreateTemp(filepath.Dir(name), ".pending-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if err = f.Chmod(mode); err == nil {
		_, err = f.Write(b)
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), name)
}
func controllerIdentity(dir string) (tls.Certificate, string, error) {
	key := filepath.Join(dir, "worker-client.key")
	cert := filepath.Join(dir, "worker-client.crt")
	if _, err := os.Stat(cert); os.IsNotExist(err) {
		keyPEM, err := os.ReadFile(key)
		if os.IsNotExist(err) {
			priv, e := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
			if e != nil {
				return tls.Certificate{}, "", e
			}
			der, e := x509.MarshalPKCS8PrivateKey(priv)
			if e != nil {
				return tls.Certificate{}, "", e
			}
			keyPEM = pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})
			err = writeAtomic(key, keyPEM, 0600)
		}
		if err != nil {
			return tls.Certificate{}, "", err
		}
		block, _ := pem.Decode(keyPEM)
		if block == nil {
			return tls.Certificate{}, "", errors.New("invalid controller private key")
		}
		signer, err := x509.ParsePKCS8PrivateKey(block.Bytes)
		if err != nil {
			return tls.Certificate{}, "", err
		}
		priv, ok := signer.(*ecdsa.PrivateKey)
		if !ok {
			return tls.Certificate{}, "", errors.New("expected EC controller key")
		}
		serial, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 128))
		if err != nil {
			return tls.Certificate{}, "", err
		}
		tmpl := x509.Certificate{SerialNumber: serial, Subject: pkix.Name{CommonName: "moss-cloud-controller"}, NotBefore: time.Now().Add(-time.Minute), NotAfter: time.Now().AddDate(2, 0, 0), KeyUsage: x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageClientAuth}}
		der, err := x509.CreateCertificate(rand.Reader, &tmpl, &tmpl, &priv.PublicKey, priv)
		if err != nil {
			return tls.Certificate{}, "", err
		}
		if err = writeAtomic(cert, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), 0644); err != nil {
			return tls.Certificate{}, "", err
		}
	}
	crt, err := tls.LoadX509KeyPair(cert, key)
	if err != nil {
		return crt, "", err
	}
	data, err := os.ReadFile(cert)
	return crt, string(data), err
}

func openGateway(ctx context.Context) (*gateway, error) {
	dir := stateDir()
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", filepath.Join(dir, "environments.sqlite"))
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	g := &gateway{db: db, ctx: ctx, instance: randomID(32), origin: os.Getenv("MOSS_WEB_ORIGIN"), auth: os.Getenv("MOSS_WEB_AUTH_SERVER"), renderer: env("MOSS_GATEWAY_RENDERER", "/renderer"), sessions: make(map[string]*session), pending: make(map[string]oidcLogin), attempts: make(map[string]limit)}
	if !validOrigin(g.origin, false) || !validOrigin(g.auth, false) || os.Getenv("MOSS_WEB_IMAGE") == "" {
		db.Close()
		return nil, errors.New("expected MOSS_WEB_ORIGIN, MOSS_WEB_AUTH_SERVER and MOSS_WEB_IMAGE")
	}
	_, err = db.Exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS mobile_sessions(id TEXT PRIMARY KEY, env TEXT NOT NULL, refresh BLOB NOT NULL, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS controller(id INTEGER PRIMARY KEY, owner TEXT, until INTEGER);
 CREATE TABLE IF NOT EXISTS workers(id TEXT PRIMARY KEY,endpoint TEXT UNIQUE NOT NULL,ca TEXT NOT NULL,capacity INTEGER NOT NULL,accepting INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS worker_join_tickets(hash TEXT PRIMARY KEY,expires INTEGER NOT NULL,claimant TEXT,completed INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS worker_placements(owner TEXT PRIMARY KEY,worker TEXT NOT NULL REFERENCES workers(id));`)
	if err == nil {
		now := time.Now()
		_, err = db.Exec(`INSERT INTO controller VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET owner=excluded.owner,until=excluded.until WHERE controller.until<?`, g.instance, now.Add(15*time.Second).UnixMilli(), now.UnixMilli())
	}
	if err == nil {
		err = g.lease(db)
	}
	if err == nil {
		mode := filepath.Join(dir, "auth-mode")
		b, e := os.ReadFile(mode)
		if os.IsNotExist(e) {
			e = writeAtomic(mode, []byte("server"), 0600)
		} else if e == nil && string(bytes.TrimSpace(b)) != "server" {
			e = errors.New("incompatible authentication mode")
		}
		err = e
	}
	if err == nil {
		g.cert, g.publicCert, err = controllerIdentity(dir)
	}
	if err == nil {
		err = g.registerLocal()
	}
	if err != nil {
		g.close()
		return nil, err
	}
	return g, nil
}

type reader interface {
	QueryRow(string, ...any) *sql.Row
	Query(string, ...any) (*sql.Rows, error)
}

func (g *gateway) lease(q reader) error {
	var ok bool
	if err := q.QueryRow("SELECT EXISTS(SELECT 1 FROM controller WHERE id=1 AND owner=? AND until>=?)", g.instance, time.Now().UnixMilli()).Scan(&ok); err != nil {
		return err
	}
	if !ok {
		return errors.New("another environment controller is active")
	}
	return nil
}
func (g *gateway) close() {
	g.db.Exec("DELETE FROM controller WHERE owner=?", g.instance)
	g.db.Close()
}
func noRedirect(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
