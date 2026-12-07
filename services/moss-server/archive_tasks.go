package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
)

var taskScopePart = regexp.MustCompile("[^a-zA-Z0-9_-]")

func readObjectFile(path string) settingObject {
	var result settingObject
	if data, err := os.ReadFile(path); err == nil {
		_ = json.Unmarshal(data, &result)
	}
	return result
}
func readTaskScope(profile, id string) ([]settingObject, error) {
	dir := filepath.Join(profile, "tasks", taskScopePart.ReplaceAllString(id, "-"))
	files, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	tasks := []settingObject{}
	for _, file := range files {
		if !file.Type().IsRegular() || !strings.HasSuffix(file.Name(), ".json") || strings.HasPrefix(file.Name(), ".") {
			continue
		}
		raw := readObjectFile(filepath.Join(dir, file.Name()))
		id, ok := raw["id"].(string)
		subject, _ := raw["subject"].(string)
		if !ok || strings.TrimSpace(id) == "" || strings.TrimSpace(subject) == "" || section(raw, "metadata")["_internal"] == true {
			continue
		}
		status := settingString(raw["status"])
		if status != "in_progress" && status != "completed" {
			status = "pending"
		}
		var owner any
		if v, ok := raw["owner"].(string); ok {
			owner = v
		}
		desc, _ := raw["description"].(string)
		active, _ := raw["activeForm"].(string)
		blocked := []string{}
		list, _ := raw["blockedBy"].([]any)
		for _, v := range list {
			if b, ok := v.(string); ok {
				blocked = append(blocked, b)
			}
		}
		tasks = append(tasks, settingObject{"id": id, "subject": subject, "description": desc, "activeForm": active, "owner": owner, "status": status, "blockedBy": blocked})
	}
	sort.SliceStable(tasks, func(i, j int) bool {
		a, b := tasks[i]["id"].(string), tasks[j]["id"].(string)
		x, ex := strconv.Atoi(integerPrefix.FindString(a))
		y, ey := strconv.Atoi(integerPrefix.FindString(b))
		if ex == nil && ey == nil {
			return x < y
		}
		return a < b
	})
	return tasks, nil
}
func recTasks(rec archivedSession) ([]settingObject, error) {
	empty := []settingObject{}
	if rec.ProfileDir == "" {
		return empty, nil
	}
	ids := []string{rec.TranscriptID, rec.ID}
	root := filepath.Join(rec.ProfileDir, "teams")
	teams, err := os.ReadDir(root)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	newest, team := float64(0), ""
	for _, entry := range teams {
		if !entry.IsDir() {
			continue
		}
		cfg := readObjectFile(filepath.Join(root, entry.Name(), "config.json"))
		lead, _ := cfg["leadSessionId"].(string)
		stamp, _ := strconv.ParseFloat(asText(cfg["createdAt"]), 64)
		if lead != "" && slices.Contains(ids, lead) && (team == "" || stamp > newest) {
			team = entry.Name()
			newest = stamp
		}
	}
	if team != "" {
		ids = []string{team}
	}
	for _, id := range ids {
		if id != "" {
			tasks, err := readTaskScope(rec.ProfileDir, id)
			if !errors.Is(err, os.ErrNotExist) {
				return tasks, err
			}
		}
	}
	return empty, nil
}
