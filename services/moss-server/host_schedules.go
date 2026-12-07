package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var cronPart = regexp.MustCompile(`^(\*|[0-9]+)(?:-([0-9]+))?(?:/([0-9]+))?$`)

func validateCron(expr string) error {
	parts := strings.Fields(expr)
	if len(parts) != 5 {
		return problem(400, "需要五段数字 cron 表达式")
	}
	// Keep the numeric subset shared by Croner and the Host scheduler.
	minField := []int{0, 0, 1, 1, 0}
	maxField := []int{59, 23, 31, 12, 7}
	for i, field := range parts {
		for _, item := range strings.Split(field, ",") {
			match := cronPart.FindStringSubmatch(item)
			if match == nil {
				return problem(400, "需要五段数字 cron 表达式")
			}
			start := minField[i]
			if match[1] != "*" {
				v, err := strconv.Atoi(match[1])
				if err != nil || v < minField[i] || v > maxField[i] {
					return problem(400, "Invalid cron expression")
				}
				start = v
			}
			if match[2] != "" {
				end, err := strconv.Atoi(match[2])
				if err != nil || match[1] == "*" || end < start || end > maxField[i] {
					return problem(400, "Invalid cron expression")
				}
			}
			if match[3] != "" {
				step, err := strconv.Atoi(match[3])
				if err != nil || step < 1 {
					return problem(400, "Invalid cron expression")
				}
			}
		}
	}
	return nil
}

func changeSchedule(ctx context.Context, tx *sql.Tx, a *accessClaims, h hostTarget, id string, f fields) (any, error) {
	if err := currentScope(ctx, tx, a, hostScope(a, h, "sessions:create")); err != nil {
		return nil, err
	}
	access, err := readHostAccess(ctx, tx, h.ID, a.Organization)
	if err != nil {
		return nil, err
	}
	if !access.Allowed {
		return nil, problem(403, "电脑已停用")
	}
	deleted := string(f["deleted"]) == "true"
	var config string
	if !deleted {
		obj, err := objectField(f["config"])
		if err != nil {
			return nil, err
		}
		expr, err := hostString(obj, "cron", 100)
		if err != nil {
			return nil, err
		}
		if err := validateCron(expr); err != nil {
			return nil, err
		}
		name, err := hostString(obj, "name", 200)
		if err != nil {
			return nil, err
		}
		prompt, err := hostString(obj, "prompt", 16000)
		if err != nil {
			return nil, err
		}
		raw, err := json.Marshal(map[string]any{"name": name, "prompt": prompt, "cron": expr, "enabled": string(obj["enabled"]) != "false"})
		if err != nil {
			return nil, err
		}
		config = string(raw)
	}
	rev, ok := numericField(f["revision"])
	if !ok || math.Trunc(rev) != rev || rev < 0 || rev > 1<<53-1 {
		return nil, problem(400, "Invalid revision")
	}
	if deleted && rev == 0 {
		return nil, problem(400, "Task not found")
	}
	if !hostIdentifier.MatchString(id) {
		return nil, problem(400, "Invalid identifier")
	}
	var host, org, stored string
	var previous int64
	err = tx.QueryRowContext(ctx, "SELECT host_id,org_id,revision,config_json FROM host_schedules WHERE id=?", id).Scan(&host, &org, &previous, &stored)
	exists := err == nil
	if !exists && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if exists && (host != h.ID || org != a.Organization) {
		return nil, problem(409, "任务不能直接换电脑，请先删除原任务并等候回执。")
	}
	if previous != int64(rev) {
		return nil, problem(409, "配置已更新，请刷新后重试。")
	}
	if exists {
		if deleted {
			config = stored
		}
		_, err = tx.ExecContext(ctx, "UPDATE host_schedules SET revision=?,config_json=?,deleted=?,error=NULL,updated_at=? WHERE id=?", previous+1, config, deleted, time.Now().UnixMilli(), id)
	} else {
		n, err := countRows(ctx, tx, "SELECT COUNT(*) FROM host_schedules WHERE host_id=? AND (deleted=0 OR applied_revision<revision)", h.ID)
		if err != nil {
			return nil, err
		}
		if n >= 100 {
			return nil, problem(409, "每台电脑最多保留 100 个企业定时任务。")
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO host_schedules(id,host_id,org_id,revision,config_json,deleted,applied_revision,updated_at) VALUES(?,?,?,1,?,0,0,?)", id, h.ID, a.Organization, config, time.Now().UnixMilli()); err != nil {
			return nil, err
		}
	}
	return map[string]any{"ok": true, "revision": previous + 1}, err
}
