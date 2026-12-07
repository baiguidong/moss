package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"io"
	"os"
	"sort"
	"strings"
	"unicode/utf16"
)

type traceRecords struct{ calls, events []settingObject }

func traceNum(v any) float64 { n, _ := v.(float64); return n }
func traceUsage(preview string) settingObject {
	var data settingObject
	if json.Unmarshal([]byte(preview), &data) == nil && data != nil {
		if v := section(data, "anthropic"); v != nil {
			data = v
		}
		src := section(data, "usage")
		has := src != nil
		if !has {
			src = data
		}
		in := traceNum(src["input_tokens"]) + traceNum(src["prompt_tokens"])
		out := traceNum(src["output_tokens"]) + traceNum(src["completion_tokens"])
		usage := settingObject{"inputTokens": in, "outputTokens": out}
		for k, key := range map[string]string{"cache_read_input_tokens": "cacheReadInputTokens", "cache_creation_input_tokens": "cacheCreationInputTokens"} {
			if n, ok := src[k].(float64); ok {
				usage[key] = n
			}
		}
		if has || in != 0 || out != 0 || len(usage) > 2 {
			return usage
		}
		return nil
	}
	usage := settingObject{}
	for _, line := range strings.Split(preview, "\n") {
		line, ok := strings.CutPrefix(strings.TrimSpace(line), "data:")
		if !ok {
			continue
		}
		var event settingObject
		if json.Unmarshal([]byte(line), &event) != nil {
			continue
		}
		switch event["type"] {
		case "message_start":
			data = section(section(event, "message"), "usage")
		case "message_delta":
			data = section(event, "usage")
		default:
			continue
		}
		for k, key := range map[string]string{"input_tokens": "inputTokens", "output_tokens": "outputTokens", "cache_read_input_tokens": "cacheReadInputTokens", "cache_creation_input_tokens": "cacheCreationInputTokens"} {
			if n, ok := data[k].(float64); ok {
				usage[key] = n
			}
		}
	}
	if len(usage) == 0 {
		return nil
	}
	for _, k := range []string{"inputTokens", "outputTokens"} {
		if usage[k] == nil {
			usage[k] = 0.0
		}
	}
	return usage
}
func sortTraceRows(rows []settingObject, key string) {
	sort.SliceStable(rows, func(i, j int) bool { return asText(rows[i][key]) < asText(rows[j][key]) })
}
func traceHasStrings(row settingObject, keys ...string) bool {
	for _, k := range keys {
		if _, ok := row[k].(string); !ok {
			return false
		}
	}
	return true
}
func readTraceRecords(path string) (traceRecords, error) {
	result := traceRecords{[]settingObject{}, []settingObject{}}
	f, err := os.Open(path)
	if errors.Is(err, os.ErrNotExist) {
		return result, nil
	}
	if err != nil {
		return result, err
	}
	defer f.Close()
	reader := bufio.NewReader(f)
	ids := map[string]int{}
	for {
		line, err := reader.ReadBytes('\n')
		var row settingObject
		if json.Unmarshal(line, &row) == nil {
			if row["type"] == "event" {
				v := section(row, "event")
				if traceHasStrings(v, "id", "sessionId", "timestamp", "phase", "severity") {
					result.events = append(result.events, v)
				}
			} else {
				if row["type"] == "call" {
					row = section(row, "record")
				}
				if traceHasStrings(row, "id", "sessionId", "source", "startedAt") && section(row, "request") != nil {
					id := asText(row["id"])
					if row["usage"] == nil {
						if usage := traceUsage(asText(section(section(row, "response"), "body")["preview"])); usage != nil {
							row["usage"] = usage
						}
					}
					if i, ok := ids[id]; ok {
						result.calls[i] = row
					} else {
						ids[id] = len(result.calls)
						result.calls = append(result.calls, row)
					}
				}
			}
		}
		if err == io.EOF {
			break
		}
		if err != nil {
			return result, err
		}
	}
	sortTraceRows(result.calls, "startedAt")
	sortTraceRows(result.events, "timestamp")
	return result, nil
}
func trimTrace(v settingObject) {
	delete(section(v, "request"), "semantic")
	for _, key := range []string{"request", "response"} {
		body := section(section(v, key), "body")
		s := asText(body["preview"])
		if len(s) <= 2048 {
			continue
		}
		chars := utf16.Encode([]rune(s))
		if len(chars) > 2048 {
			body["preview"] = string(utf16.Decode(chars[:2048]))
			body["truncated"] = true
		}
	}
}

type traceSummary struct {
	APICalls int             `json:"apiCalls"`
	Failed   int             `json:"failedCalls"`
	Duration float64         `json:"totalDurationMs"`
	Input    float64         `json:"totalInputTokens"`
	Output   float64         `json:"totalOutputTokens"`
	Models   []settingObject `json:"models"`
	Updated  *string         `json:"updatedAt"`
}

func summarizeTrace(parts []traceRecords) traceSummary {
	s := traceSummary{Models: []settingObject{}}
	indices := map[string]int{}
	for _, part := range parts {
		last := ""
		for _, call := range part.calls {
			s.APICalls++
			if call["status"] == "error" || call["error"] != nil || traceNum(section(call, "response")["status"]) >= 400 {
				s.Failed++
			}
			s.Duration += traceNum(call["durationMs"])
			usage := section(call, "usage")
			s.Input += traceNum(usage["inputTokens"])
			s.Output += traceNum(usage["outputTokens"])
			last = firstText(call["completedAt"], call["startedAt"])
			if model := asText(call["model"]); model != "" {
				i, ok := indices[model]
				if !ok {
					i = len(s.Models)
					indices[model] = i
					s.Models = append(s.Models, settingObject{"model": model, "calls": 0})
				}
				s.Models[i]["calls"] = s.Models[i]["calls"].(int) + 1
			}
		}
		if last != "" && (s.Updated == nil || last > *s.Updated) {
			s.Updated = &last
		}
	}
	return s
}
