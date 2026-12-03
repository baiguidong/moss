package main

import (
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

type processQuery struct {
	PID    uint32 `json:"pid"`
	Marker string `json:"marker,omitempty"`
}

type inspectedProcess struct {
	PID           uint32 `json:"pid"`
	State         string `json:"state"`
	Started       string `json:"started,omitempty"`
	TreeExists    *bool  `json:"treeExists,omitempty"`
	MarkerMatches bool   `json:"markerMatches"`
}

// Each platform implementation compares the marker locally so command lines never cross the API.
var inspectProcess func(processQuery) inspectedProcess
var leaseMarkerPattern = regexp.MustCompile("^--moss-app-process=[a-f0-9-]{36}$")

// CIM CreationDate is microsecond precision, expressed as .NET ticks by the JS lease writer.
func cimStarted(filetime uint64) string {
	const epochDifference = 504911232000000000
	return strconv.FormatUint(filetime-filetime%10+epochDifference, 10)
}

func hasLeaseMarker(command, marker string) bool {
	for _, token := range strings.FieldsFunc(command, func(r rune) bool {
		// Match the JS /[\s"\0]+/ separators. ECMAScript excludes NEL and includes BOM.
		return r == '"' || r == 0 || r == '\ufeff' || (r != '\u0085' && unicode.IsSpace(r))
	}) {
		if token == marker {
			return true
		}
	}
	return false
}

func inspectProcesses(w http.ResponseWriter, r *http.Request) {
	if inspectProcess == nil {
		respond(w, http.StatusNotImplemented, map[string]string{"code": "unsupported_platform"})
		return
	}
	var queries []processQuery
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64*1024))
	if decoder.Decode(&queries) != nil || queries == nil || len(queries) > 256 || decoder.Decode(new(any)) != io.EOF {
		respond(w, 400, map[string]string{"code": "invalid_process_queries"})
		return
	}
	for _, q := range queries {
		if q.PID == 0 || (q.Marker != "" && !leaseMarkerPattern.MatchString(q.Marker)) {
			respond(w, 400, map[string]string{"code": "invalid_process_queries"})
			return
		}
	}
	rows := make([]inspectedProcess, 0, len(queries))
	for _, q := range queries {
		if r.Context().Err() != nil {
			return
		}
		rows = append(rows, inspectProcess(q))
	}
	respond(w, 200, rows)
}
