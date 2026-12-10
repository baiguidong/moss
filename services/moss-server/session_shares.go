package main

import (
	"bytes"
	"context"
	"database/sql"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"html"
	"io"
	"log"
	"mime"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/google/uuid"
)

//go:embed session-share.html
var sessionShareHTML string

type sessionShareRow struct {
	ID, Org, Owner, TokenHash, Name, Data string
	Created                               int64
	Expires, Revoked                      *int64
}

var shareMarkdownLink = regexp.MustCompile(`\[([^\]]+)\]\((https?://[^\s)]+|moss-attachment:[0-9]+)\)`)
var shareMarkdownStrong = regexp.MustCompile(`(?:\*\*|__)(.+?)(?:\*\*|__)`)
var shareMarkdownTableSeparator = regexp.MustCompile(`^:?-{3,}:?(?:\s*\|\s*:?-{3,}:?)*$`)

type sessionShareAttachment struct {
	ID        string `json:"id,omitempty"`
	Kind      string `json:"kind"`
	Name      string `json:"name"`
	MimeType  string `json:"mimeType"`
	Size      *int64 `json:"size"`
	DataURL   string `json:"dataUrl,omitempty"`
	ObjectKey string `json:"objectKey,omitempty"`
}

type sessionShareMessage struct {
	Role        string                   `json:"role"`
	Content     string                   `json:"content"`
	Attachments []sessionShareAttachment `json:"attachments"`
}

type sessionShareDocument struct {
	Version  int                   `json:"version,omitempty"`
	Messages []sessionShareMessage `json:"messages"`
}

func scanSessionShare(row interface{ Scan(...any) error }) (sessionShareRow, error) {
	var value sessionShareRow
	err := row.Scan(&value.ID, &value.Org, &value.Owner, &value.TokenHash, &value.Name, &value.Data, &value.Created, &value.Expires, &value.Revoked)
	return value, err
}

func sessionShareURL(base, token string) (string, error) {
	path := "/s/" + token
	if base == "" {
		return path, nil
	}
	parsed, err := url.Parse(base)
	if err != nil || parsed.User != nil || parsed.Host == "" || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return "", cloudErr(503, "SHARE_URL_UNAVAILABLE", "Server publicUrl must be HTTP(S) without credentials")
	}
	return parsed.Scheme + "://" + parsed.Host + path, nil
}

func readSessionShareBody(r *http.Request) (fields, error) {
	raw, err := io.ReadAll(io.LimitReader(r.Body, 16*1024*1024+1))
	if err != nil {
		return nil, err
	}
	if len(raw) > 16*1024*1024 {
		return nil, cloudErr(413, "REQUEST_TOO_LARGE", "会话内容不能超过 16 MB")
	}
	if !json.Valid(raw) {
		return nil, cloudErr(400, "INVALID_JSON", "Invalid JSON")
	}
	var value fields
	if json.Unmarshal(raw, &value) != nil || value == nil {
		return nil, cloudErr(400, "INVALID_INPUT", "Unexpected request field")
	}
	for key := range value {
		if key != "name" && key != "data" {
			return nil, cloudErr(400, "INVALID_INPUT", "Unexpected request field")
		}
	}
	return value, nil
}

func decodeSessionShareDataURL(value string) (string, []byte, error) {
	if !strings.HasPrefix(value, "data:") {
		return "", nil, cloudErr(400, "INVALID_INPUT", "会话附件数据无效")
	}
	metadata, payload, ok := strings.Cut(strings.TrimPrefix(value, "data:"), ",")
	media, encoded := strings.CutSuffix(metadata, ";base64")
	if !ok || !encoded {
		return "", nil, cloudErr(400, "INVALID_INPUT", "会话附件必须使用 base64 数据")
	}
	if media == "" {
		media = "application/octet-stream"
	}
	mimeType, _, err := mime.ParseMediaType(media)
	if err != nil {
		return "", nil, cloudErr(400, "INVALID_INPUT", "会话附件类型无效")
	}
	decoded, err := base64.StdEncoding.DecodeString(payload)
	if err != nil {
		return "", nil, cloudErr(400, "INVALID_INPUT", "会话附件数据无效")
	}
	if len(decoded) > 8*1024*1024 {
		return "", nil, cloudErr(413, "REQUEST_TOO_LARGE", "单个会话附件不能超过 8 MB")
	}
	return mimeType, decoded, nil
}

func sessionShareObjectKey(share, attachment string) string {
	return "data/session-shares/" + share + "/" + attachment
}

func (a sessionShareAttachment) belongsTo(share string) bool {
	return shareID.MatchString(a.ID) && a.ObjectKey == sessionShareObjectKey(share, a.ID)
}

func (a sessionShareAttachment) previewImage() bool {
	switch a.MimeType {
	case "image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp", "image/svg+xml":
		return a.Kind == "image"
	}
	return false
}

type sessionShareUpload struct {
	key, mimeType string
	data          []byte
}

func prepareSessionShareAttachments(document *sessionShareDocument, share string) ([]sessionShareUpload, error) {
	var uploads []sessionShareUpload
	for i := range document.Messages {
		message := &document.Messages[i]
		if (message.Role != "user" && message.Role != "assistant") || len(message.Content) > 500_000 || len(message.Attachments) > 20 {
			return nil, cloudErr(400, "INVALID_INPUT", "会话消息无效")
		}
		for j := range message.Attachments {
			a := &message.Attachments[j]
			if (a.Kind != "image" && a.Kind != "file") || a.Name == "" || len(a.Name) > 255 || a.ID != "" || a.ObjectKey != "" {
				return nil, cloudErr(400, "INVALID_INPUT", "会话附件无效")
			}
			if a.DataURL == "" {
				continue
			}
			media, data, err := decodeSessionShareDataURL(a.DataURL)
			if err != nil {
				return nil, err
			}
			size := int64(len(data))
			a.ID = uuid.NewString()
			a.ObjectKey = sessionShareObjectKey(share, a.ID)
			a.MimeType, a.Size, a.DataURL = media, &size, ""
			uploads = append(uploads, sessionShareUpload{a.ObjectKey, media, data})
		}
	}
	return uploads, nil
}

// Revoked rows retain the keys until all deletes succeed, including across restarts.
func (s control) cleanSessionShare(ctx context.Context, objects *objectStore, row sessionShareRow) error {
	var document sessionShareDocument
	if err := json.Unmarshal([]byte(row.Data), &document); err != nil {
		return err
	}
	for _, message := range document.Messages {
		for _, attachment := range message.Attachments {
			if !attachment.belongsTo(row.ID) {
				continue
			}
			if objects == nil {
				var state string
				objects, state = s.cloudState(ctx)
				if state != "ready" {
					return cloudErr(503, "STORAGE_"+strings.ToUpper(state), "Cloud storage is "+state)
				}
			}
			if _, err := objects.client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: objects.bucket, Key: &attachment.ObjectKey}); err != nil {
				return err
			}
		}
	}
	_, err := s.db.ExecContext(ctx, "UPDATE session_shares SET dataJson='{}' WHERE id=? AND revokedAt IS NOT NULL", row.ID)
	return err
}

func (s control) cleanRevokedSessionShares(ctx context.Context, objects *objectStore) error {
	// An upload starts hidden and has a five-minute deadline. Allow it to finish
	// before collecting a snapshot left behind by an interrupted server.
	rows, err := s.db.QueryContext(ctx, "SELECT id FROM session_shares WHERE revokedAt<? AND dataJson<>'{}'", time.Now().Add(-10*time.Minute).UnixMilli())
	if err != nil {
		return err
	}
	ids, err := scanStrings(rows)
	if err != nil {
		return err
	}
	for _, id := range ids {
		row := sessionShareRow{ID: id}
		err := s.db.QueryRowContext(ctx, "SELECT dataJson FROM session_shares WHERE id=? AND revokedAt IS NOT NULL AND dataJson<>'{}'", id).Scan(&row.Data)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return err
		}
		if err := s.cleanSessionShare(ctx, objects, row); err != nil {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			log.Printf("session share %s: object cleanup failed: %v", id, err)
		}
	}
	return nil
}

func (s control) createSessionShare(ctx context.Context, a *accessClaims, fields fields) (any, error) {
	if err := currentScope(ctx, s.db, a, "sessions:list"); err != nil {
		return nil, err
	}
	name := strings.TrimSpace(stringField(fields, "name"))
	if name == "" {
		name = "Moss 会话分享"
	}
	if len(name) > 255 {
		return nil, cloudErr(400, "INVALID_INPUT", "分享标题过长")
	}
	data := fields["data"]
	if len(data) == 0 || len(data) > 16*1024*1024 || !json.Valid(data) {
		return nil, cloudErr(400, "INVALID_INPUT", "会话内容无效或过大")
	}
	var document sessionShareDocument
	if err := json.Unmarshal(data, &document); err != nil || len(document.Messages) == 0 || len(document.Messages) > 200 {
		return nil, cloudErr(400, "INVALID_INPUT", "会话消息数量无效")
	}
	token := randomURL(32)
	shareURL, err := sessionShareURL(s.c.Server.PublicURL, token)
	if err != nil {
		return nil, err
	}
	row := sessionShareRow{ID: uuid.NewString(), Org: a.Organization, Owner: a.Subject, TokenHash: tokenHash(token), Name: name, Created: time.Now().UnixMilli()}
	uploads, err := prepareSessionShareAttachments(&document, row.ID)
	if err != nil {
		return nil, err
	}
	data, err = json.Marshal(document)
	if err != nil {
		return nil, err
	}
	row.Data = string(data)
	var objects *objectStore
	if len(uploads) > 0 {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, 5*time.Minute)
		defer cancel()
		var state string
		objects, state = s.cloudState(ctx)
		if state != "ready" {
			return nil, cloudErr(503, "STORAGE_"+strings.ToUpper(state), "Cloud storage is "+state)
		}
		row.Revoked = &row.Created
	}
	_, err = s.db.ExecContext(ctx, "INSERT INTO session_shares(id,orgId,ownerUserId,tokenHash,name,dataJson,createdAt,expiresAt,revokedAt) VALUES(?,?,?,?,?,?,?,?,?)",
		row.ID, row.Org, row.Owner, row.TokenHash, row.Name, row.Data, row.Created, row.Expires, row.Revoked)
	if err != nil {
		return nil, err
	}
	for _, upload := range uploads {
		_, err := objects.client.PutObject(ctx, &s3.PutObjectInput{Bucket: objects.bucket, Key: &upload.key, Body: bytes.NewReader(upload.data), ContentType: aws.String(upload.mimeType)})
		if err != nil {
			cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
			defer cancel()
			return nil, errors.Join(err, s.cleanSessionShare(cleanup, objects, row))
		}
	}
	if len(uploads) > 0 {
		if _, err := s.db.ExecContext(ctx, "UPDATE session_shares SET revokedAt=NULL WHERE id=? AND revokedAt=?", row.ID, row.Created); err != nil {
			return nil, err
		}
	}
	return map[string]any{"id": row.ID, "name": row.Name, "url": shareURL, "createdAt": row.Created, "expiresAt": row.Expires}, nil
}

func (s control) sessionShareManagement(w http.ResponseWriter, r *http.Request, a *accessClaims) error {
	ctx := r.Context()
	if err := currentScope(ctx, s.db, a, "sessions:list"); err != nil {
		cloudJSON(w, 403, map[string]any{"error": map[string]string{"code": "FORBIDDEN", "message": err.Error()}})
		return nil
	}
	if r.Method == "POST" {
		fields, err := readSessionShareBody(r)
		if err != nil {
			shareFailure(w, err, false)
			return nil
		}
		result, err := s.createSessionShare(ctx, a, fields)
		if err != nil {
			shareFailure(w, err, false)
			return nil
		}
		cloudJSON(w, http.StatusCreated, result)
		return nil
	}
	if r.Method == "DELETE" {
		id := r.PathValue("id")
		if !shareID.MatchString(id) {
			shareFailure(w, cloudErr(400, "INVALID_INPUT", "分享 ID 无效"), false)
			return nil
		}
		row, err := scanSessionShare(s.db.QueryRowContext(ctx, "SELECT id,orgId,ownerUserId,tokenHash,name,dataJson,createdAt,expiresAt,revokedAt FROM session_shares WHERE id=? AND orgId=? AND ownerUserId=?", id, a.Organization, a.Subject))
		if errors.Is(err, sql.ErrNoRows) {
			shareFailure(w, cloudErr(404, "SHARE_NOT_FOUND", "分享不存在"), false)
			return nil
		}
		if err != nil {
			shareFailure(w, err, false)
			return nil
		}
		if row.Revoked == nil {
			_, err = s.db.ExecContext(ctx, "UPDATE session_shares SET revokedAt=? WHERE id=? AND orgId=? AND ownerUserId=? AND revokedAt IS NULL", time.Now().UnixMilli(), id, a.Organization, a.Subject)
			if err != nil {
				shareFailure(w, err, false)
				return nil
			}
		}
		if err := s.cleanSessionShare(ctx, nil, row); err != nil {
			shareFailure(w, err, false)
			return nil
		}
		cloudJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return nil
	}
	shareFailure(w, cloudErr(405, "METHOD_NOT_ALLOWED", "不支持此操作"), false)
	return nil
}

func (s control) findSessionShare(ctx context.Context, token string) (sessionShareRow, error) {
	if !shareToken.MatchString(token) {
		return sessionShareRow{}, sql.ErrNoRows
	}
	return scanSessionShare(s.db.QueryRowContext(ctx, "SELECT id,orgId,ownerUserId,tokenHash,name,dataJson,createdAt,expiresAt,revokedAt FROM session_shares WHERE tokenHash=?", tokenHash(token)))
}

func renderShareMarkdown(message sessionShareMessage, share, token string) string {
	content := shareMarkdownLink.ReplaceAllStringFunc(html.EscapeString(message.Content), func(value string) string {
		match := shareMarkdownLink.FindStringSubmatch(value)
		if len(match) != 3 {
			return value
		}
		if index, ok := strings.CutPrefix(match[2], "moss-attachment:"); ok {
			i, err := strconv.Atoi(index)
			if err != nil || i < 0 || i >= len(message.Attachments) {
				return match[1]
			}
			a := message.Attachments[i]
			if !a.belongsTo(share) {
				return match[1]
			}
			return `<a download="` + html.EscapeString(a.Name) + `" href="/s/` + token + `/attachments/` + a.ID + `">` + match[1] + `</a>`
		}
		return `<a href="` + match[2] + `" target="_blank" rel="noreferrer">` + match[1] + `</a>`
	})
	content = shareMarkdownStrong.ReplaceAllString(content, `<strong>$1</strong>`)
	lines := strings.Split(strings.ReplaceAll(content, "\r\n", "\n"), "\n")
	var out strings.Builder
	paragraph := []string{}
	list := false
	inCode := false
	flushParagraph := func() {
		if len(paragraph) == 0 {
			return
		}
		out.WriteString("<p>")
		out.WriteString(strings.Join(paragraph, "<br>"))
		out.WriteString("</p>")
		paragraph = nil
	}
	closeList := func() {
		if list {
			out.WriteString("</ul>")
			list = false
		}
	}
	for index := 0; index < len(lines); index++ {
		line := lines[index]
		if strings.HasPrefix(line, "```") {
			flushParagraph()
			closeList()
			if inCode {
				out.WriteString("</code></pre>")
			} else {
				out.WriteString("<pre><code>")
			}
			inCode = !inCode
			continue
		}
		if inCode {
			out.WriteString(line + "\n")
			continue
		}
		trimmed := strings.TrimSpace(line)
		if index+1 < len(lines) && strings.Contains(trimmed, "|") && isShareTableSeparator(strings.TrimSpace(lines[index+1])) {
			flushParagraph()
			closeList()
			headers := splitShareTableRow(trimmed)
			index += 2
			rows := [][]string{}
			for index < len(lines) {
				row := strings.TrimSpace(lines[index])
				if row == "" || !strings.Contains(row, "|") {
					break
				}
				rows = append(rows, splitShareTableRow(row))
				index++
			}
			out.WriteString("<div class=\"table-wrap\"><table><thead><tr>")
			for _, cell := range headers {
				out.WriteString("<th>" + cell + "</th>")
			}
			out.WriteString("</tr></thead><tbody>")
			for _, row := range rows {
				out.WriteString("<tr>")
				for cellIndex := range headers {
					cell := ""
					if cellIndex < len(row) {
						cell = row[cellIndex]
					}
					out.WriteString("<td>" + cell + "</td>")
				}
				out.WriteString("</tr>")
			}
			out.WriteString("</tbody></table></div>")
			index--
			continue
		}
		switch {
		case trimmed == "":
			flushParagraph()
			closeList()
		case strings.HasPrefix(trimmed, "### "):
			flushParagraph()
			closeList()
			out.WriteString("<h4>" + strings.TrimSpace(trimmed[4:]) + "</h4>")
		case strings.HasPrefix(trimmed, "## "):
			flushParagraph()
			closeList()
			out.WriteString("<h3>" + strings.TrimSpace(trimmed[3:]) + "</h3>")
		case strings.HasPrefix(trimmed, "# "):
			flushParagraph()
			closeList()
			out.WriteString("<h2>" + strings.TrimSpace(trimmed[2:]) + "</h2>")
		case strings.HasPrefix(trimmed, "- ") || strings.HasPrefix(trimmed, "* "):
			flushParagraph()
			if !list {
				out.WriteString("<ul>")
				list = true
			}
			out.WriteString("<li>" + strings.TrimSpace(trimmed[2:]) + "</li>")
		default:
			paragraph = append(paragraph, line)
		}
	}
	if inCode {
		out.WriteString("</code></pre>")
	}
	flushParagraph()
	closeList()
	return out.String()
}

func isShareTableSeparator(line string) bool {
	line = strings.TrimSpace(line)
	if strings.HasPrefix(line, "|") {
		line = strings.TrimSpace(strings.TrimPrefix(line, "|"))
	}
	if strings.HasSuffix(line, "|") {
		line = strings.TrimSpace(strings.TrimSuffix(line, "|"))
	}
	return shareMarkdownTableSeparator.MatchString(line)
}

func splitShareTableRow(line string) []string {
	line = strings.TrimSpace(line)
	if strings.HasPrefix(line, "|") {
		line = strings.TrimSpace(strings.TrimPrefix(line, "|"))
	}
	if strings.HasSuffix(line, "|") {
		line = strings.TrimSpace(strings.TrimSuffix(line, "|"))
	}
	parts := strings.Split(line, "|")
	for index := range parts {
		parts[index] = strings.TrimSpace(parts[index])
	}
	return parts
}

func formatShareSize(size *int64) string {
	if size == nil || *size < 0 {
		return ""
	}
	value := float64(*size)
	unit := "B"
	if value >= 1024 {
		value /= 1024
		unit = "KB"
	}
	if value >= 1024 {
		value /= 1024
		unit = "MB"
	}
	if unit == "B" {
		return strconv.FormatInt(*size, 10) + " B"
	}
	return strconv.FormatFloat(value, 'f', 1, 64) + " " + unit
}

func renderShareAttachments(attachments []sessionShareAttachment, share, token string) string {
	var out strings.Builder
	for _, attachment := range attachments {
		name := html.EscapeString(attachment.Name)
		meta := html.EscapeString(formatShareSize(attachment.Size))
		if attachment.belongsTo(share) {
			path := html.EscapeString("/s/" + token + "/attachments/" + attachment.ID)
			if attachment.previewImage() {
				out.WriteString(`<figure class="attachment-image"><img loading="lazy" src="` + path + `" alt="` + name + `"><figcaption>` + name + `</figcaption></figure>`)
			} else {
				out.WriteString(`<a class="attachment-file" download="` + name + `" href="` + path + `"><span class="attachment-icon">↧</span><span><strong>` + name + `</strong><small>` + meta + `</small></span></a>`)
			}
			continue
		}
		if attachment.Kind == "image" && strings.HasPrefix(attachment.DataURL, "data:image/") {
			out.WriteString(`<figure class="attachment-image"><img loading="lazy" src="` + html.EscapeString(attachment.DataURL) + `" alt="` + name + `"><figcaption>` + name + `</figcaption></figure>`)
			continue
		}
		if strings.HasPrefix(attachment.DataURL, "data:") {
			out.WriteString(`<a class="attachment-file" download="` + name + `" href="` + html.EscapeString(attachment.DataURL) + `"><span class="attachment-icon">↧</span><span><strong>` + name + `</strong><small>` + meta + `</small></span></a>`)
		} else {
			out.WriteString(`<div class="attachment-file unavailable"><span class="attachment-icon">□</span><span><strong>` + name + `</strong><small>` + meta + ` · 原文件不可用</small></span></div>`)
		}
	}
	return out.String()
}

func (s control) publicSessionShare(w http.ResponseWriter, r *http.Request, token string, row sessionShareRow) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		shareFailure(w, cloudErr(405, "METHOD_NOT_ALLOWED", "不支持此操作"), true)
		return
	}
	if row.Revoked != nil || row.Expires != nil && *row.Expires <= time.Now().UnixMilli() {
		shareFailure(w, cloudErr(410, "SHARE_EXPIRED", "分享已失效"), true)
		return
	}
	var document sessionShareDocument
	if err := json.Unmarshal([]byte(row.Data), &document); err != nil {
		shareFailure(w, err, true)
		return
	}
	items := make([]string, 0, len(document.Messages))
	for _, message := range document.Messages {
		role := "assistant"
		if message.Role == "user" {
			role = "user"
		}
		label := "Moss"
		if message.Role == "user" {
			label = "用户"
		}
		items = append(items, `<article class="message `+role+`"><div class="avatar">`+map[string]string{"user": "你", "assistant": "M"}[role]+`</div><div class="message-content"><div class="message-role">`+label+`</div><div class="markdown">`+renderShareMarkdown(message, row.ID, token)+`</div><div class="attachments">`+renderShareAttachments(message.Attachments, row.ID, token)+`</div></div></article>`)
	}
	nonce := randomURL(18)
	page := strings.NewReplacer("{{TITLE}}", html.EscapeString(row.Name), "{{MESSAGES}}", strings.Join(items, ""), "{{NONCE}}", nonce).Replace(sessionShareHTML)
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; img-src 'self' data:; style-src 'nonce-"+nonce+"'; base-uri 'none'; frame-ancestors 'none'")
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = w.Write([]byte(page))
	}
}

func (s control) publicSessionShareAttachment(w http.ResponseWriter, r *http.Request, token, attachmentID string) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		shareFailure(w, cloudErr(405, "METHOD_NOT_ALLOWED", "不支持此操作"), false)
		return
	}
	row, err := s.findSessionShare(r.Context(), token)
	if errors.Is(err, sql.ErrNoRows) {
		shareFailure(w, cloudErr(404, "SHARE_NOT_FOUND", "分享不存在"), false)
		return
	}
	if err != nil {
		shareFailure(w, err, false)
		return
	}
	if row.Revoked != nil || row.Expires != nil && *row.Expires <= time.Now().UnixMilli() {
		shareFailure(w, cloudErr(410, "SHARE_EXPIRED", "分享已失效"), false)
		return
	}
	var document sessionShareDocument
	if err := json.Unmarshal([]byte(row.Data), &document); err != nil {
		shareFailure(w, err, false)
		return
	}
	var attachment *sessionShareAttachment
	for messageIndex := range document.Messages {
		for attachmentIndex := range document.Messages[messageIndex].Attachments {
			candidate := &document.Messages[messageIndex].Attachments[attachmentIndex]
			if candidate.ID == attachmentID {
				attachment = candidate
				break
			}
		}
		if attachment != nil {
			break
		}
	}
	if attachment == nil || !attachment.belongsTo(row.ID) {
		shareFailure(w, cloudErr(404, "ATTACHMENT_NOT_FOUND", "分享附件不存在"), false)
		return
	}
	objects, state := s.cloudState(r.Context())
	if state != "ready" {
		shareFailure(w, cloudErr(503, "STORAGE_"+strings.ToUpper(state), "Cloud storage is "+state), false)
		return
	}
	contentType := "application/octet-stream"
	if parsed, _, parseErr := mime.ParseMediaType(attachment.MimeType); parseErr == nil && parsed != "" {
		contentType = parsed
	}
	setHeaders := func(size *int64) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Type", contentType)
		w.Header().Set("Content-Security-Policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'")
		disposition := "attachment"
		if attachment.previewImage() {
			disposition = "inline"
		}
		w.Header().Set("Content-Disposition", disposition+"; filename*=UTF-8''"+strings.ReplaceAll(url.QueryEscape(attachment.Name), "+", "%20"))
		if size != nil {
			w.Header().Set("Content-Length", strconv.FormatInt(*size, 10))
		}
	}
	objectFailure := func(err error) {
		var status interface{ HTTPStatusCode() int }
		if errors.As(err, &status) && status.HTTPStatusCode() == http.StatusNotFound {
			err = cloudErr(404, "ATTACHMENT_NOT_FOUND", "分享附件不存在")
		}
		shareFailure(w, err, false)
	}
	if r.Method == http.MethodHead {
		head, err := objects.client.HeadObject(r.Context(), &s3.HeadObjectInput{Bucket: objects.bucket, Key: &attachment.ObjectKey})
		if err != nil {
			objectFailure(err)
			return
		}
		setHeaders(head.ContentLength)
		w.WriteHeader(http.StatusOK)
		return
	}
	object, err := objects.client.GetObject(r.Context(), &s3.GetObjectInput{Bucket: objects.bucket, Key: &attachment.ObjectKey})
	if err != nil {
		objectFailure(err)
		return
	}
	defer object.Body.Close()
	setHeaders(object.ContentLength)
	w.WriteHeader(http.StatusOK)
	_, _ = io.Copy(w, object.Body)
}

func (s control) publicSessionShareIfPresent(w http.ResponseWriter, r *http.Request, token string) bool {
	row, err := s.findSessionShare(r.Context(), token)
	if errors.Is(err, sql.ErrNoRows) {
		return false
	}
	if err != nil {
		shareFailure(w, err, true)
		return true
	}
	s.publicSessionShare(w, r, token, row)
	return true
}
