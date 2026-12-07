package main

import (
	"bytes"
	"encoding/json"
	"os"
	"strconv"
	"strings"
	"time"
)

// Keep transcript property order inside content and usage. Node hashes the
// JSON.stringify representation returned to the desktop, including that order.
type traceMessage struct {
	ID              string          `json:"id"`
	Type            string          `json:"type"`
	Content         json.RawMessage `json:"content"`
	Timestamp       string          `json:"timestamp"`
	TimestampSource string          `json:"timestampSource"`
	ToolUseResult   json.RawMessage `json:"toolUseResult,omitempty"`
	Model           *string         `json:"model,omitempty"`
	Usage           json.RawMessage `json:"usage,omitempty"`
	UsageKey        *string         `json:"usageKey,omitempty"`
	ParentUUID      *string         `json:"parentUuid,omitempty"`
	ParentToolUseID *string         `json:"parentToolUseId,omitempty"`
	Sidechain       *bool           `json:"isSidechain,omitempty"`
}

func traceISO(t time.Time) string { return t.UTC().Format("2006-01-02T15:04:05.000Z") }
func rawText(values ...json.RawMessage) *string {
	for _, v := range values {
		if len(v) > 0 && v[0] == '"' {
			var s string
			if json.Unmarshal(v, &s) == nil {
				return &s
			}
		}
	}
	return nil
}
func firstRaw(values ...json.RawMessage) json.RawMessage {
	for _, v := range values {
		if len(v) > 0 && string(v) != "null" {
			return v
		}
	}
	return nil
}
func traceTimestamp(raw json.RawMessage) (string, bool) {
	if text := rawText(raw); text != nil {
		for _, layout := range []string{time.RFC3339Nano, "2006-01-02"} {
			if t, err := time.Parse(layout, *text); err == nil {
				return traceISO(t), true
			}
		}
	}
	if n, ok := numericField(raw); ok && len(raw) > 0 && (raw[0] == '-' || raw[0] >= '0' && raw[0] <= '9') && n >= -8640000000000000 && n <= 8640000000000000 {
		return traceISO(time.UnixMilli(int64(n))), true
	}
	return "", false
}
func traceNumericUsage(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 || raw[0] != '{' {
		return nil
	}
	d := json.NewDecoder(bytes.NewReader(raw))
	_, _ = d.Token()
	fields := []string{}
	for d.More() {
		k, _ := d.Token()
		var v json.RawMessage
		if d.Decode(&v) != nil {
			break
		}
		if n, ok := numericField(v); ok && len(v) > 0 && (v[0] == '-' || v[0] >= '0' && v[0] <= '9') {
			key, _ := canonicalJSON(k)
			value, _ := canonicalJSON(n)
			fields = append(fields, key+":"+value)
		}
	}
	return json.RawMessage("{" + strings.Join(fields, ",") + "}")
}
func readTraceMessages(path string) []traceMessage {
	out := []traceMessage{}
	data, err := os.ReadFile(path)
	if err != nil {
		return out
	}
	seen := map[string]bool{}
	previous := traceISO(time.Unix(0, 0))
	index := -1
	for _, line := range bytes.Split(data, []byte{'\n'}) {
		var row fields
		if json.Unmarshal(line, &row) != nil || string(row["isSidechain"]) == "true" {
			continue
		}
		kind := stringField(row, "type")
		switch kind {
		case "user", "assistant", "system", "attachment":
			index++
		default:
			continue
		}
		if kind == "attachment" {
			continue
		}
		var msg fields
		_ = json.Unmarshal(row["message"], &msg)
		content := firstRaw(msg["content"], row["content"], row["prompt"])
		if content == nil {
			continue
		}
		var blocks []fields
		if json.Unmarshal(content, &blocks) == nil {
			for _, b := range blocks {
				block := stringField(b, "type")
				if kind == "user" && block == "tool_result" || kind == "assistant" && block == "tool_use" {
					kind = block
					break
				}
			}
		}
		id := "trace-message-" + strconv.Itoa(index)
		if value := rawText(row["uuid"], row["id"]); value != nil {
			id = *value
		}
		ts, valid := traceTimestamp(firstRaw(row["timestamp"], msg["timestamp"]))
		source := "explicit"
		if !valid {
			ts = previous
		}
		if !valid || stringField(row, "timestampSource") == "inherited" {
			source = "inherited"
		}
		previous = ts
		if seen[id] {
			continue
		}
		seen[id] = true
		entry := traceMessage{ID: id, Type: kind, Content: content, Timestamp: ts, TimestampSource: source, ToolUseResult: row["toolUseResult"], Model: rawText(firstRaw(msg["model"], row["model"])), Usage: traceNumericUsage(firstRaw(msg["usage"], row["usage"])), UsageKey: rawText(firstRaw(msg["id"], row["usageKey"])), ParentUUID: rawText(row["parentUuid"]), ParentToolUseID: rawText(row["parent_tool_use_id"], row["parentToolUseId"])}
		if raw := string(row["isSidechain"]); raw == "true" || raw == "false" {
			b := raw == "true"
			entry.Sidechain = &b
		}
		out = append(out, entry)
	}
	return out
}
