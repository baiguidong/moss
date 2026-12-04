// Package cloudid implements the identity encoding shared with the Node controller.
package cloudid

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"strings"
)

// Key matches JSON.stringify, including for HTML and Unicode line separators.
func Key(parts ...string) string {
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(parts)
	s := strings.TrimSuffix(b.String(), "\n")
	var out strings.Builder
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+1 < len(s) {
			if strings.HasPrefix(s[i:], `\u2028`) || strings.HasPrefix(s[i:], `\u2029`) {
				if s[i+5] == '8' {
					out.WriteRune('\u2028')
				} else {
					out.WriteRune('\u2029')
				}
				i += 5
				continue
			}
			out.WriteByte(s[i])
			i++
		}
		out.WriteByte(s[i])
	}
	return out.String()
}

func Digest(s string) string          { sum := sha256.Sum256([]byte(s)); return hex.EncodeToString(sum[:]) }
func Environment(owner string) string { return "env-" + Digest(owner)[:24] }
