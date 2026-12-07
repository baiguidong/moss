package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"math"
	"net/http"
	"regexp"
	"strconv"
	"strings"
)

var imOffset = regexp.MustCompile("^offset:([0-9]+)$")

type directoryPerson struct {
	ID           string  `json:"id"`
	Name         string  `json:"name"`
	Email        *string `json:"email"`
	DepartmentID *string `json:"departmentId"`
	Status       string  `json:"status"`
}

func (s control) imDirectory(w http.ResponseWriter, r *http.Request, a *accessClaims, c imConnection) error {
	offset := int64(0)
	if cursor := r.URL.Query().Get("cursor"); cursor != "" {
		data, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(cursor, "="))
		m := imOffset.FindStringSubmatch(string(data))
		if err != nil || m == nil {
			return problem(400, "Invalid OpenIM directory cursor")
		}
		offset, err = strconv.ParseInt(m[1], 10, 64)
		if err != nil || offset > 1<<53-1 {
			return problem(400, "Invalid OpenIM directory cursor")
		}
	}
	limit, err := strconv.ParseFloat(r.URL.Query().Get("limit"), 64)
	if err != nil || limit == 0 || math.IsNaN(limit) {
		limit = 200
	}
	limit = min(200, max(1, limit))
	tree, err := departments(r.Context(), s.db, a.Organization)
	if err != nil {
		return err
	}
	rows, err := s.db.QueryContext(r.Context(), "SELECT id,name,email,department_id,status FROM users WHERE org_id=? AND deleted_at IS NULL AND status='active' ORDER BY created_at", a.Organization)
	if err != nil {
		return err
	}
	defer rows.Close()
	users := []directoryPerson{}
	counts := map[string]int{}
	for rows.Next() {
		var u directoryPerson
		if err := rows.Scan(&u.ID, &u.Name, &u.Email, &u.DepartmentID, &u.Status); err != nil {
			return err
		}
		if u.Email != nil {
			email := strings.ToLower(strings.TrimSpace(*u.Email))
			_, domain, _ := strings.Cut(email, "@")
			if email == "" || domain == "local" || domain == "users.internal.moss" {
				u.Email = nil
			}
		}
		if u.DepartmentID != nil {
			counts[*u.DepartmentID]++
		}
		users = append(users, u)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	deps := []settingObject{}
	for i := range tree {
		d := &tree[i]
		d.UserCount = counts[d.ID]
		deps = append(deps, settingObject{"id": d.ID, "name": d.Name, "parentId": d.Parent, "userCount": d.UserCount})
	}
	// The cursor revision is Node's JSON.stringify of the full, ordered directory.
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(struct {
		Departments []department      `json:"departments"`
		Users       []directoryPerson `json:"users"`
	}{tree, users}); err != nil {
		return err
	}
	revision := tokenHash(strings.TrimSuffix(buf.String(), "\n"))[:24]
	start := min(offset, int64(len(users)))
	end := min(start+int64(limit), int64(len(users)))
	var next *string
	if end < int64(len(users)) {
		v := base64.RawURLEncoding.EncodeToString([]byte("offset:" + strconv.FormatInt(end, 10)))
		next = &v
	}
	type entry struct {
		directoryPerson
		OpenIMID string `json:"openimUserID"`
	}
	page := []entry{}
	for _, u := range users[start:end] {
		page = append(page, entry{u, imID(c.config.InstanceID, a.Organization, u.ID)})
	}
	writeJSON(w, 200, settingObject{"departments": deps, "users": page, "revision": revision, "nextCursor": next})
	return nil
}
