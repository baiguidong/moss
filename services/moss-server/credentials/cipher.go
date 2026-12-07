// Package credentials reads the on-disk envelopes shared by Moss Server and its CLIs.
package credentials

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

type header struct {
	Scheme        string `json:"scheme"`
	KDF           string `json:"kdf"`
	Salt          []byte `json:"salt"`
	IdentityCheck []byte `json:"identityCheck"`
	KeyCheck      []byte `json:"keyCheck"`
	CreatedAt     int64  `json:"createdAt"`
}
type envelope struct {
	IV  []byte `json:"iv"`
	Tag []byte `json:"tag"`
	CT  []byte `json:"ct"`
}
type document struct {
	Version    int                            `json:"version"`
	Encryption header                         `json:"encryption"`
	Values     map[string]map[string]envelope `json:"values"`
}

const identity = "moss-server-credentials"
const scope = "service-secrets"

func check(value, salt []byte) []byte {
	h := sha256.New()
	h.Write(value)
	h.Write(salt)
	return h.Sum(nil)[:16]
}
func newHeader(key []byte, id string) header {
	salt := make([]byte, 16)
	rand.Read(salt)
	return header{"aes-256-gcm", "hkdf-sha256", salt, check([]byte(id), salt), check(key, salt), time.Now().UnixMilli()}
}
func fieldCipher(key []byte, h header, id, scope string) (cipher.AEAD, error) {
	if len(key) != 32 || h.Scheme != "aes-256-gcm" || h.KDF != "hkdf-sha256" || len(h.Salt) != 16 || subtle.ConstantTimeCompare(check([]byte(id), h.Salt), h.IdentityCheck) != 1 || subtle.ConstantTimeCompare(check(key, h.Salt), h.KeyCheck) != 1 {
		return nil, errors.New("credential header and key do not match")
	}
	derived, err := hkdf.Key(sha256.New, key, h.Salt, "moss-credentials-v1\x00"+id+"\x00"+scope, 32)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(derived)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

// JavaScript's JSON.stringify keeps <, >, &, U+2028 and U+2029 literal.
// Only replace actual Unicode characters when encoding strings (never literal escape sequences).
func jsString(s string) string {
	var b bytes.Buffer
	e := json.NewEncoder(&b)
	e.SetEscapeHTML(false)
	// Split first so literal backslash-u sequences keep their normal JSON escaping.
	var out strings.Builder
	out.WriteByte('"')
	for len(s) > 0 {
		i := strings.IndexAny(s, "\u2028\u2029")
		part := s
		if i >= 0 {
			part = s[:i]
		}
		b.Reset()
		_ = e.Encode(part)
		out.Write(b.Bytes()[1 : b.Len()-2])
		if i < 0 {
			break
		}
		out.WriteString(s[i : i+3])
		s = s[i+3:]
	}
	out.WriteByte('"')
	return out.String()
}
func StringArray(values ...string) string {
	quoted := make([]string, len(values))
	for i, value := range values {
		quoted[i] = jsString(value)
	}
	return "[" + strings.Join(quoted, ",") + "]"
}
func seal(aead cipher.AEAD, value string, aad string) envelope {
	iv := make([]byte, aead.NonceSize())
	rand.Read(iv)
	combined := aead.Seal(nil, iv, []byte(value), []byte(aad))
	n := len(combined) - aead.Overhead()
	return envelope{iv, combined[n:], combined[:n]}
}
func openField(aead cipher.AEAD, record envelope, aad string) (string, error) {
	if len(record.IV) != aead.NonceSize() || len(record.Tag) != aead.Overhead() || record.CT == nil {
		return "", errors.New("invalid encrypted credential")
	}
	data := append(bytes.Clone(record.CT), record.Tag...)
	value, err := aead.Open(nil, record.IV, data, []byte(aad))
	return string(value), err
}
