package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
)

// Forward only request-correlated progress and the projected response.
// A disconnected POST is never reissued to the business service.
func streamReply(w http.ResponseWriter, body io.Reader, op operation, policy grant) (string, error) {
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	flush := http.NewResponseController(w).Flush
	if err := flush(); err != nil {
		return "unknown", err
	}
	reader := bufio.NewScanner(io.LimitReader(body, 16<<20))
	reader.Buffer(make([]byte, 4096), maxReply)
	var payload bytes.Buffer
	for reader.Scan() {
		line := reader.Text()
		if line != "" {
			if strings.HasPrefix(line, "data:") {
				if payload.Len()+len(line) > maxReply {
					return "unknown", errors.New("MCP event exceeds limit")
				}
				payload.WriteString(strings.TrimPrefix(strings.TrimPrefix(line, "data:"), " "))
				payload.WriteByte('\n')
			}
			continue
		}
		data := bytes.TrimSpace(payload.Bytes())
		if len(data) == 0 {
			payload.Reset()
			continue
		}
		var envelope struct {
			ID     json.RawMessage `json:"id"`
			Method string          `json:"method"`
			Params struct {
				Token json.RawMessage `json:"progressToken"`
			} `json:"params"`
		}
		if err := json.Unmarshal(data, &envelope); err != nil {
			return "unknown", err
		}
		terminal := len(envelope.ID) > 0 && bytes.Equal(envelope.ID, op.ID) && envelope.Method == ""
		outcome := "unknown"
		if terminal {
			var err error
			data, outcome, err = projectReply(op.Method, data, policy)
			if err != nil {
				return "unknown", err
			}
		} else if envelope.Method != "notifications/progress" || len(envelope.ID) > 0 || len(op.Params.Meta.Token) == 0 || !bytes.Equal(op.Params.Meta.Token, envelope.Params.Token) {
			payload.Reset()
			continue
		}
		var compact bytes.Buffer
		if err := json.Compact(&compact, data); err != nil {
			return "unknown", err
		}
		if _, err := fmt.Fprintf(w, "event: message\ndata: %s\n\n", compact.Bytes()); err != nil {
			return outcome, err
		}
		if err := flush(); err != nil {
			return outcome, err
		}
		if terminal {
			return outcome, nil
		}
		payload.Reset()
	}
	return "unknown", io.ErrUnexpectedEOF
}
