package main

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"time"
	"unicode/utf16"

	"github.com/google/uuid"
)

func updateMail(ctx context.Context, tx *sql.Tx, a *accessClaims, id, action string, f fields) (any, error) {
	if action != "accept" && action != "heartbeat" && action != "complete" && action != "fail" {
		return nil, mailFailure(404, "AGENT_MAIL_ROUTE_NOT_FOUND", "Agent Mail route not found")
	}
	read := func() (mailMessage, error) {
		return scanMail(tx.QueryRowContext(ctx, mailSelect+"WHERE m.id=? AND m.org_id=? AND m.to_user_id=?", id, a.Organization, a.Subject))
	}
	m, err := read()
	if errors.Is(err, sql.ErrNoRows) {
		return nil, mailMissing()
	}
	if err != nil {
		return nil, err
	}
	if action == "accept" && m.Status != "leased" || action != "accept" && m.Status != "accepted" && m.Status != "running" {
		return nil, mailFailure(409, "AGENT_MAIL_INVALID_STATE", "Message cannot be updated from state "+m.Status)
	}
	if m.consumer == nil || *m.consumer != stringField(f, "consumer_id") || m.leaseHash == nil || *m.leaseHash != tokenHash(stringField(f, "lease_token")) {
		return nil, mailFailure(409, "AGENT_MAIL_LEASE_MISMATCH", "Agent Mail lease is no longer valid")
	}
	now := time.Now().UnixMilli()
	if m.leaseUntil == nil || *m.leaseUntil <= now {
		return nil, mailFailure(409, "AGENT_MAIL_LEASE_EXPIRED", "Agent Mail lease has expired")
	}
	switch action {
	case "accept":
		until := now + 600000
		if m.Mode == "manual" {
			until = m.Expires
		}
		_, err = tx.ExecContext(ctx, "UPDATE agent_mail_messages SET status='accepted',accepted_at=?,lease_until=? WHERE id=?", now, until, id)
	case "heartbeat":
		_, err = tx.ExecContext(ctx, "UPDATE agent_mail_messages SET status='running',lease_until=? WHERE id=?", now+600000, id)
	default:
		status := "completed"
		var detail *string
		if action == "fail" {
			status = "failed"
			message := truncateText(mailText(f, "error"), 2000)
			if message == "" {
				message = "Agent Mail execution failed"
			}
			detail = &message
		}
		_, err = tx.ExecContext(ctx, "UPDATE agent_mail_messages SET status=?,error=?,completed_at=?,lease_until=NULL WHERE id=?", status, detail, now, id)
	}
	if err != nil {
		return nil, err
	}
	m, err = read()
	return map[string]any{"message": m}, err
}
func claimConsumer(ctx context.Context, tx *sql.Tx, a *accessClaims, id string, now int64) (int64, error) {
	var current string
	var until int64
	err := tx.QueryRowContext(ctx, "SELECT consumer_id,lease_until FROM agent_mail_consumers WHERE org_id=? AND user_id=?", a.Organization, a.Subject).Scan(&current, &until)
	next := now + 45000
	if errors.Is(err, sql.ErrNoRows) {
		_, err = tx.ExecContext(ctx, "INSERT INTO agent_mail_consumers(org_id,user_id,consumer_id,lease_until,updated_at) VALUES(?,?,?,?,?)", a.Organization, a.Subject, id, next, now)
	} else if err == nil {
		if current != id && until > now {
			return 0, mailFailure(409, "AGENT_MAIL_CONSUMER_ACTIVE", "Another consumer holds the mailbox lease")
		}
		_, err = tx.ExecContext(ctx, "UPDATE agent_mail_consumers SET consumer_id=?,lease_until=?,updated_at=? WHERE org_id=? AND user_id=?", id, next, now, a.Organization, a.Subject)
	}
	return next, err
}
func requireMailbox(ctx context.Context, q queryer, a *accessClaims, device string) error {
	var n int
	if err := q.QueryRowContext(ctx, `SELECT COUNT(*) FROM host_credentials c JOIN hosts h ON h.id=c.host_id JOIN users u ON u.id=h.user_id AND u.org_id=h.org_id
 JOIN host_mailboxes m ON m.host_id=h.id AND m.org_id=h.org_id AND m.user_id=h.user_id LEFT JOIN host_access ac ON ac.host_id=h.id
 WHERE c.token_hash=? AND h.org_id=? AND h.user_id=? AND u.status='active' AND u.deleted_at IS NULL AND COALESCE(ac.revoked,0)=0`, tokenHash(device), a.Organization, a.Subject).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		return mailFailure(403, "MAILBOX_HOST_REQUIRED", "请在工作电脑管理中指定接收邮箱的电脑，并在该电脑登录。")
	}
	return nil
}

func (s control) leaseMail(ctx context.Context, a *accessClaims, consumer, device string, limit int) (map[string]any, bool, error) {
	// The existing protocol renews the consumer lease even when delivery is refused.
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback()
	if err := activeMailCaller(ctx, tx, a); err != nil {
		return nil, false, err
	}
	consumerUntil, err := claimConsumer(ctx, tx, a, consumer, time.Now().UnixMilli())
	if err != nil {
		return nil, false, err
	}
	if err := tx.Commit(); err != nil {
		return nil, false, err
	}
	tx, err = beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback()
	if err := requireMailbox(ctx, tx, a, device); err != nil {
		return nil, false, err
	}
	now := time.Now().UnixMilli()
	org, user := a.Organization, a.Subject
	if _, err := tx.ExecContext(ctx, "UPDATE agent_mail_messages SET status='expired',error=COALESCE(error,'Message expired before completion'),completed_at=?,lease_until=NULL WHERE org_id=? AND to_user_id=? AND status IN ('queued','leased','accepted','running') AND expires_at<=?", now, org, user, now); err != nil {
		return nil, false, err
	}
	if _, err := tx.ExecContext(ctx, "UPDATE agent_mail_messages SET status='failed',error=COALESCE(error,'Maximum delivery attempts exceeded'),completed_at=?,lease_until=NULL WHERE org_id=? AND to_user_id=? AND status IN ('leased','accepted','running') AND lease_until<=? AND attempts>=5", now, org, user, now); err != nil {
		return nil, false, err
	}
	if _, err := tx.ExecContext(ctx, "UPDATE agent_mail_messages SET status='queued',consumer_id=NULL,lease_token_hash=NULL,lease_until=NULL WHERE org_id=? AND to_user_id=? AND status IN ('leased','accepted','running') AND lease_until<=? AND attempts<5 AND expires_at>?", org, user, now, now); err != nil {
		return nil, false, err
	}
	messages, err := listMail(ctx, tx, "WHERE m.org_id=? AND m.to_user_id=? AND m.status='queued' AND COALESCE(acl.mode,'manual')<>'blocked' ORDER BY m.created_at LIMIT ?", org, user, limit)
	if err != nil {
		return nil, false, err
	}
	result := map[string]any{"consumerId": consumer, "consumerLeaseUntil": consumerUntil, "leaseUntil": nil, "leaseToken": nil, "messages": messages}
	if len(messages) > 0 {
		token := uuid.NewString()
		until := now + 60000
		for i := range messages {
			m := &messages[i]
			if _, err := tx.ExecContext(ctx, "UPDATE agent_mail_messages SET status='leased',consumer_id=?,lease_token_hash=?,lease_until=?,attempts=attempts+1 WHERE id=? AND status='queued'", consumer, tokenHash(token), until, m.ID); err != nil {
				return nil, false, err
			}
			m.Status = "leased"
			m.Attempts++
		}
		result["leaseToken"], result["leaseUntil"] = token, until
	}
	return result, len(messages) > 0, tx.Commit()
}

func (s control) pullMail(r *http.Request, a *accessClaims, f fields) (any, error) {
	consumer := mailText(f, "consumer_id")
	if consumer == "" || len(utf16.Encode([]rune(consumer))) > 128 {
		return nil, mailFailure(400, "AGENT_MAIL_INVALID_CONSUMER", "consumerId is required and must not exceed 128 characters")
	}
	rawWait, _ := numericField(f["wait_ms"])
	wait := time.Duration(max(0, min(25000, rawWait))) * time.Millisecond
	limit, _ := numericField(f["limit"])
	device := r.Header.Get("X-Moss-Device-Credential")
	if device == "" && a.Role == "host" {
		device = bearer(r)
	}
	deadline := time.Now().Add(wait)
	wake, cancel := s.mail.subscribe(a.Organization, a.Subject)
	defer cancel()
	for {
		result, found, err := s.leaseMail(r.Context(), a, consumer, device, mailLimit(limit, 1, 10))
		if err != nil || found || !time.Now().Before(deadline) {
			return result, err
		}
		timer := time.NewTimer(min(time.Second, time.Until(deadline)))
		select {
		case <-timer.C:
		case <-wake:
			timer.Stop()
		case <-r.Context().Done():
			timer.Stop()
			return nil, mailFailure(499, "AGENT_MAIL_PULL_ABORTED", "Mailbox pull was aborted")
		}
	}
}
