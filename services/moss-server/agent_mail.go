package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf16"

	"github.com/google/uuid"
)

type mailError struct {
	status        int
	code, message string
}

func (e *mailError) Error() string                   { return e.message }
func mailFailure(status int, code, msg string) error { return &mailError{status, code, msg} }
func mailMissing() error {
	return mailFailure(404, "AGENT_MAIL_NOT_FOUND", "Agent Mail message was not found")
}

type mailMessage struct {
	ID                  string  `json:"messageId"`
	Org                 string  `json:"orgId"`
	From                string  `json:"fromUserId"`
	FromName            string  `json:"fromName"`
	To                  string  `json:"toUserId"`
	ToName              string  `json:"toName"`
	Subject             string  `json:"subject"`
	Content             string  `json:"content"`
	Thread              string  `json:"threadId"`
	Reply               *string `json:"replyTo"`
	Hop                 int     `json:"hopCount"`
	Status              string  `json:"status"`
	Mode                string  `json:"deliveryMode"`
	Attempts            int     `json:"attempts"`
	Error               *string `json:"error"`
	Created             int64   `json:"createdAt"`
	Expires             int64   `json:"expiresAt"`
	Accepted            *int64  `json:"acceptedAt"`
	Completed           *int64  `json:"completedAt"`
	consumer, leaseHash *string
	leaseUntil          *int64
}

const mailSelect = `SELECT m.id,m.org_id,m.from_user_id,s.name,m.to_user_id,r.name,m.subject,m.content,m.thread_id,m.reply_to,m.hop_count,m.status,
 COALESCE(acl.mode,CASE WHEN m.from_user_id=m.to_user_id THEN 'auto' ELSE 'manual' END),m.attempts,m.error,m.created_at,m.expires_at,m.accepted_at,m.completed_at,m.consumer_id,m.lease_token_hash,m.lease_until
 FROM agent_mail_messages m JOIN users s ON s.id=m.from_user_id JOIN users r ON r.id=m.to_user_id
 LEFT JOIN agent_mail_acl acl ON acl.org_id=m.org_id AND acl.owner_user_id=m.to_user_id AND acl.sender_user_id=m.from_user_id `

func scanMail(row interface{ Scan(...any) error }) (mailMessage, error) {
	var m mailMessage
	err := row.Scan(&m.ID, &m.Org, &m.From, &m.FromName, &m.To, &m.ToName, &m.Subject, &m.Content, &m.Thread, &m.Reply, &m.Hop, &m.Status, &m.Mode, &m.Attempts, &m.Error, &m.Created, &m.Expires, &m.Accepted, &m.Completed, &m.consumer, &m.leaseHash, &m.leaseUntil)
	return m, err
}
func listMail(ctx context.Context, q queryer, where string, args ...any) ([]mailMessage, error) {
	rows, err := q.QueryContext(ctx, mailSelect+where, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []mailMessage{}
	for rows.Next() {
		m, err := scanMail(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, m)
	}
	return list, rows.Err()
}
func mailLimit(v float64, def, maxVal int) int {
	n := math.Floor(v)
	if n == 0 || math.IsNaN(n) {
		return def
	}
	return int(min(float64(maxVal), max(1, n)))
}
func mailText(f fields, key string) string { v, _ := f.str(key); return strings.TrimSpace(v) }

type mailRecipient struct {
	ID   string  `json:"userId"`
	Name string  `json:"name"`
	Dep  *string `json:"departmentId"`
	Mode string  `json:"mode"`
}

func mailRecipientByID(ctx context.Context, q queryer, a *accessClaims, id string) (mailRecipient, error) {
	var u mailRecipient
	if id == "" {
		return u, mailFailure(400, "AGENT_MAIL_RECIPIENT_REQUIRED", "Recipient user ID is required")
	}
	err := q.QueryRowContext(ctx, "SELECT id,name,department_id FROM users WHERE id=? AND org_id=? AND status='active'", id, a.Organization).Scan(&u.ID, &u.Name, &u.Dep)
	if errors.Is(err, sql.ErrNoRows) {
		return u, mailFailure(404, "AGENT_MAIL_RECIPIENT_NOT_FOUND", "Recipient is not an active user in this organization")
	}
	return u, err
}
func mailRecipients(ctx context.Context, q queryer, a *accessClaims, query string, limit int) (any, error) {
	norm := strings.ToLower(strings.TrimSpace(query))
	pat := "%" + strings.NewReplacer("!", "!!", "%", "!%", "_", "!_").Replace(norm) + "%"
	rows, err := q.QueryContext(ctx, `SELECT u.id,u.name,u.department_id,COALESCE(acl.mode,CASE WHEN u.id=? THEN 'auto' ELSE 'manual' END)
 FROM users u LEFT JOIN agent_mail_acl acl ON acl.org_id=u.org_id AND acl.owner_user_id=? AND acl.sender_user_id=u.id
 WHERE u.org_id=? AND u.status='active' AND (?='' OR lower(u.name) LIKE ? ESCAPE '!' OR lower(u.email) LIKE ? ESCAPE '!' OR lower(u.id)=?)
 ORDER BY CASE WHEN lower(u.id)=? THEN 0 WHEN lower(u.name)=? THEN 1 ELSE 2 END,lower(u.name),u.created_at LIMIT ?`, a.Subject, a.Subject, a.Organization, norm, pat, pat, norm, norm, norm, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []mailRecipient{}
	for rows.Next() {
		var u mailRecipient
		if err := rows.Scan(&u.ID, &u.Name, &u.Dep, &u.Mode); err != nil {
			return nil, err
		}
		result = append(result, u)
	}
	return result, rows.Err()
}
func mailACL(ctx context.Context, tx *sql.Tx, a *accessClaims, id, mode string) (any, error) {
	u, err := mailRecipientByID(ctx, tx, a, id)
	if err != nil {
		return nil, err
	}
	if mode != "manual" && mode != "auto" && mode != "blocked" {
		return nil, mailFailure(400, "AGENT_MAIL_INVALID_ACL", "ACL mode must be blocked, manual, or auto")
	}
	if id == a.Subject && mode != "auto" {
		return nil, mailFailure(400, "AGENT_MAIL_INVALID_ACL", "Messages from the current user are always trusted")
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM agent_mail_acl WHERE org_id=? AND owner_user_id=? AND sender_user_id=?", a.Organization, a.Subject, id); err != nil {
		return nil, err
	}
	now := time.Now().UnixMilli()
	if _, err := tx.ExecContext(ctx, "INSERT INTO agent_mail_acl(org_id,owner_user_id,sender_user_id,mode,updated_at) VALUES(?,?,?,?,?)", a.Organization, a.Subject, id, mode, now); err != nil {
		return nil, err
	}
	if mode == "blocked" {
		if _, err := tx.ExecContext(ctx, "UPDATE agent_mail_messages SET status='failed',error='Recipient blocked this sender',completed_at=? WHERE org_id=? AND to_user_id=? AND from_user_id=? AND status='queued'", now, a.Organization, a.Subject, id); err != nil {
			return nil, err
		}
	}
	u.Mode = mode
	return map[string]any{"entry": u}, nil
}
func checkMailQuota(ctx context.Context, tx *sql.Tx, a *accessClaims, to string, now int64) error {
	var hour, day int
	if err := tx.QueryRowContext(ctx, "SELECT COUNT(CASE WHEN created_at>=? THEN 1 END),COUNT(*) FROM agent_mail_messages WHERE org_id=? AND from_user_id=? AND created_at>=?", now-3600000, a.Organization, a.Subject, now-86400000).Scan(&hour, &day); err != nil {
		return err
	}
	if hour >= 60 || day >= 500 {
		return mailFailure(429, "AGENT_MAIL_RATE_LIMITED", "Agent Mail sending quota exceeded")
	}
	n, err := countRows(ctx, tx, "SELECT COUNT(*) FROM agent_mail_messages WHERE org_id=? AND to_user_id=? AND status IN ('queued','leased','accepted','running')", a.Organization, to)
	if err != nil {
		return err
	}
	if n >= 1000 {
		return mailFailure(429, "AGENT_MAIL_BACKLOG_FULL", "Recipient Agent Mail backlog is full")
	}
	return nil
}
func sendMail(ctx context.Context, tx *sql.Tx, a *accessClaims, f fields, header string) (mailMessage, bool, error) {
	var m mailMessage
	content, subject, client := mailText(f, "content"), mailText(f, "subject"), mailText(f, "client_message_id")
	if len(f["client_message_id"]) == 0 || string(f["client_message_id"]) == "null" {
		client = strings.TrimSpace(header)
	}
	if content == "" {
		return m, false, mailFailure(400, "AGENT_MAIL_INVALID_MESSAGE", "Message content is required")
	}
	if len(content) > 65536 {
		return m, false, mailFailure(413, "AGENT_MAIL_CONTENT_TOO_LARGE", "Message content exceeds 65536 bytes")
	}
	longSubject := func() error {
		return mailFailure(400, "AGENT_MAIL_SUBJECT_TOO_LONG", "Message subject exceeds 200 characters")
	}
	if len(utf16.Encode([]rune(subject))) > 200 {
		return m, false, longSubject()
	}
	if client == "" || len(utf16.Encode([]rune(client))) > 128 {
		return m, false, mailFailure(400, "AGENT_MAIL_INVALID_IDEMPOTENCY_KEY", "clientMessageId is required and must not exceed 128 characters")
	}
	m, err := scanMail(tx.QueryRowContext(ctx, mailSelect+"WHERE m.from_user_id=? AND m.client_message_id=?", a.Subject, client))
	if err == nil {
		return m, true, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return m, false, err
	}
	to := mailText(f, "to_user_id")
	thread := uuid.NewString()
	hop := 0
	var parent *string
	if id := mailText(f, "reply_to"); id != "" {
		p, err := scanMail(tx.QueryRowContext(ctx, mailSelect+"WHERE m.id=? AND m.org_id=? AND (m.from_user_id=? OR m.to_user_id=?)", id, a.Organization, a.Subject, a.Subject))
		if errors.Is(err, sql.ErrNoRows) {
			return m, false, mailFailure(404, "AGENT_MAIL_REPLY_NOT_FOUND", "Reply target was not found")
		}
		if err != nil {
			return m, false, err
		}
		counterpart := p.From
		if p.From == a.Subject {
			counterpart = p.To
		}
		if to != "" && to != counterpart {
			return m, false, mailFailure(400, "AGENT_MAIL_REPLY_RECIPIENT_MISMATCH", "Reply recipient does not match the original thread")
		}
		to, thread, parent = counterpart, p.Thread, &id
		if err := tx.QueryRowContext(ctx, "SELECT MAX(hop_count)+1 FROM agent_mail_messages WHERE org_id=? AND thread_id=?", a.Organization, thread).Scan(&hop); err != nil {
			return m, false, err
		}
		if subject == "" {
			subject = p.Subject
			if subject != "" && !strings.HasPrefix(strings.ToLower(subject), "re:") {
				subject = "Re: " + subject
			}
		}
		if len(utf16.Encode([]rune(subject))) > 200 {
			return m, false, longSubject()
		}
		if hop > 8 {
			return m, false, mailFailure(409, "AGENT_MAIL_HOP_LIMIT", "Agent Mail thread exceeded 8 hops")
		}
	}
	if _, err := mailRecipientByID(ctx, tx, a, to); err != nil {
		return m, false, err
	}
	if to != a.Subject {
		n, err := countRows(ctx, tx, "SELECT COUNT(*) FROM agent_mail_acl WHERE org_id=? AND owner_user_id=? AND sender_user_id=? AND mode='blocked'", a.Organization, to, a.Subject)
		if err != nil {
			return m, false, err
		}
		if n > 0 {
			return m, false, mailFailure(403, "AGENT_MAIL_SENDER_BLOCKED", "Recipient does not accept Agent Mail from this user")
		}
	}
	now := time.Now().UnixMilli()
	if err := checkMailQuota(ctx, tx, a, to, now); err != nil {
		return m, false, err
	}
	id := uuid.NewString()
	if _, err := tx.ExecContext(ctx, `INSERT INTO agent_mail_messages(id,org_id,from_user_id,to_user_id,client_message_id,subject,content,thread_id,reply_to,hop_count,status,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,'queued',?,?)`, id, a.Organization, a.Subject, to, client, subject, content, thread, parent, hop, now, now+7*86400000); err != nil {
		return m, false, err
	}
	m, err = scanMail(tx.QueryRowContext(ctx, mailSelect+"WHERE m.id=?", id))
	return m, false, err
}

func deleteMail(ctx context.Context, tx *sql.Tx, a *accessClaims, id string) (any, error) {
	n, err := countRows(ctx, tx, "SELECT COUNT(*) FROM agent_mail_messages WHERE id=? AND org_id=? AND (from_user_id=? OR to_user_id=?)", id, a.Organization, a.Subject, a.Subject)
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, mailMissing()
	}
	n, err = countRows(ctx, tx, "SELECT COUNT(*) FROM agent_mail_deletions WHERE message_id=? AND user_id=?", id, a.Subject)
	if err != nil {
		return nil, err
	}
	if n == 0 {
		_, err = tx.ExecContext(ctx, "INSERT INTO agent_mail_deletions(message_id,user_id,deleted_at) VALUES(?,?,?)", id, a.Subject, time.Now().UnixMilli())
	}
	return map[string]any{"messageId": id, "deleted": n == 0}, err
}

type mailNotices struct {
	mu      sync.Mutex
	waiters map[[2]string]map[chan struct{}]struct{}
}

func (n *mailNotices) subscribe(org, user string) (chan struct{}, func()) {
	n.mu.Lock()
	defer n.mu.Unlock()
	key := [2]string{org, user}
	ch := make(chan struct{}, 1)
	if n.waiters == nil {
		n.waiters = make(map[[2]string]map[chan struct{}]struct{})
	}
	if n.waiters[key] == nil {
		n.waiters[key] = make(map[chan struct{}]struct{})
	}
	n.waiters[key][ch] = struct{}{}
	return ch, func() {
		n.mu.Lock()
		defer n.mu.Unlock()
		delete(n.waiters[key], ch)
		if len(n.waiters[key]) == 0 {
			delete(n.waiters, key)
		}
	}
}
func (n *mailNotices) wake(org, user string) {
	n.mu.Lock()
	defer n.mu.Unlock()
	for ch := range n.waiters[[2]string{org, user}] {
		select {
		case ch <- struct{}{}:
		default:
		}
	}
}

func readMailBody(r *http.Request, large bool) (fields, error) {
	maxBytes := int64(8192)
	if large {
		maxBytes = 81920
	}
	raw, err := io.ReadAll(io.LimitReader(r.Body, maxBytes+1))
	if err != nil {
		return nil, err
	}
	if int64(len(raw)) > maxBytes {
		return nil, mailFailure(413, "AGENT_MAIL_REQUEST_TOO_LARGE", "Agent Mail request body is too large")
	}
	if len(raw) == 0 {
		return fields{}, nil
	}
	if !json.Valid(raw) {
		return nil, mailFailure(400, "AGENT_MAIL_INVALID_JSON", "Request body must contain valid JSON")
	}
	var f fields
	if json.Unmarshal(raw, &f) != nil || f == nil {
		return nil, mailFailure(400, "AGENT_MAIL_INVALID_JSON", "JSON body must be an object")
	}
	return f, nil
}

func (s control) mailRoute(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	err := s.mailRequest(w, r, a)
	if err == nil {
		return nil
	}
	var m *mailError
	if errors.As(err, &m) {
		writeJSON(w, m.status, map[string]string{"error": m.message, "code": m.code})
		return nil
	}
	return err
}
func (s control) mailRequest(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	ctx := r.Context()
	base := "/api/v1/agent-mail/"
	path := strings.TrimPrefix(r.URL.Path, base)
	parts := strings.Split(path, "/")
	scope := "agent-mail:receive"
	if path == "recipients" || path == "outbox" || path == "messages" {
		scope = "agent-mail:send"
	}
	if r.Method == "DELETE" && parts[0] == "messages" {
		if !hasScope(a.Scopes, "agent-mail:send") && !hasScope(a.Scopes, "agent-mail:receive") {
			return mailFailure(403, "AGENT_MAIL_INTERNAL_ERROR", "Missing any scope: agent-mail:send, agent-mail:receive")
		}
	} else if !hasScope(a.Scopes, scope) {
		return mailFailure(403, "AGENT_MAIL_INTERNAL_ERROR", "Missing scope: "+scope)
	}
	var f fields
	var err error
	if r.Method == "POST" || r.Method == "PUT" {
		f, err = readMailBody(r, path == "messages")
		if err != nil {
			return err
		}
	}
	limit, _ := strconv.ParseFloat(r.URL.Query().Get("limit"), 64)
	if path == "pull" && r.Method == "POST" {
		result, err := s.pullMail(r, a, f)
		if err != nil {
			return err
		}
		writeJSON(w, 200, result)
		return nil
	}
	tx, err := beginWrite(ctx, s.db, s.c.Database.Driver)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := activeMailCaller(ctx, tx, a); err != nil {
		return err
	}
	var result any
	status := 200
	var notify string
	switch {
	case r.Method == "GET" && (path == "recipients" || path == "acl"):
		key, query, count := "recipients", r.URL.Query().Get("query"), mailLimit(limit, 20, 50)
		if path == "acl" {
			key, query, count = "entries", "", 50
		}
		var list any
		list, err = mailRecipients(ctx, tx, a, query, count)
		result = map[string]any{key: list}
	case r.Method == "GET" && (path == "inbox" || path == "outbox"):
		column := "m.to_user_id"
		if path == "outbox" {
			column = "m.from_user_id"
		}
		var messages []mailMessage
		messages, err = listMail(ctx, tx, "WHERE m.org_id=? AND "+column+"=? AND NOT EXISTS(SELECT 1 FROM agent_mail_deletions d WHERE d.message_id=m.id AND d.user_id=?) ORDER BY m.created_at DESC LIMIT ?", a.Organization, a.Subject, a.Subject, mailLimit(limit, 50, 100))
		result = map[string]any{"messages": messages}
	case r.Method == "PUT" && len(parts) == 2 && parts[0] == "acl":
		result, err = mailACL(ctx, tx, a, parts[1], stringField(f, "mode"))
	case r.Method == "POST" && path == "messages":
		var msg mailMessage
		var duplicate bool
		msg, duplicate, err = sendMail(ctx, tx, a, f, r.Header.Get("Idempotency-Key"))
		if !duplicate {
			notify = msg.To
			status = 201
		}
		result = map[string]any{"duplicate": duplicate, "message": msg}
	case r.Method == "DELETE" && len(parts) == 2 && parts[0] == "messages":
		result, err = deleteMail(ctx, tx, a, strings.TrimSpace(parts[1]))
	case r.Method == "POST" && len(parts) == 3 && parts[0] == "messages":
		result, err = updateMail(ctx, tx, a, parts[1], parts[2], f)
	default:
		return mailFailure(404, "AGENT_MAIL_ROUTE_NOT_FOUND", "Agent Mail route not found")
	}
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	if notify != "" {
		s.mail.wake(a.Organization, notify)
	}
	writeJSON(w, status, result)
	return nil
}
func activeMailCaller(ctx context.Context, tx *sql.Tx, a *accessClaims) error {
	n, err := countRows(ctx, tx, "SELECT COUNT(*) FROM users WHERE id=? AND org_id=? AND status='active'", a.Subject, a.Organization)
	if err != nil {
		return err
	}
	if n == 0 {
		return mailFailure(403, "AGENT_MAIL_ACCOUNT_DISABLED", "The authenticated Moss Server user is not active")
	}
	return nil
}
