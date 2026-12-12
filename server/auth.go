package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"math"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// PBKDF2-HMAC-SHA256, one 32-byte block (Python's default SHA256 dklen).
func pbkdf2(password, salt []byte, iterations int) []byte {
	mac := hmac.New(sha256.New, password)
	mac.Write(salt)
	var block [4]byte
	binary.BigEndian.PutUint32(block[:], 1)
	mac.Write(block[:])
	u := mac.Sum(nil)
	out := append([]byte(nil), u...)
	for i := 1; i < iterations; i++ {
		mac.Reset()
		mac.Write(u)
		u = mac.Sum(u[:0])
		for j := range out {
			out[j] ^= u[j]
		}
	}
	return out
}
func verifyPassword(password, hash string) bool {
	if password == "" {
		return false
	}
	p := strings.Split(hash, ":")
	if len(p) != 4 || p[0] != "pbkdf2_sha256" {
		return false
	}
	n, err := strconv.Atoi(p[1])
	if err != nil || n <= 0 {
		return false
	}
	salt, err := hex.DecodeString(p[2])
	if err != nil {
		return false
	}
	want, err := hex.DecodeString(p[3])
	if err != nil {
		return false
	}
	return subtle.ConstantTimeCompare(pbkdf2([]byte(password), salt, n), want) == 1
}
func bearer(r *http.Request) string {
	s := r.Header.Get("Authorization")
	if !strings.HasPrefix(s, "Bearer ") {
		return ""
	}
	return strings.TrimSpace(s[7:])
}
func clientIP(r *http.Request) string {
	if s := strings.TrimSpace(r.Header.Get("CF-Connecting-IP")); s != "" {
		return s
	}
	if s := r.Header.Get("X-Real-IP"); s != "" {
		return strings.TrimSpace(s)
	}
	h, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil {
		return h
	}
	if r.RemoteAddr != "" {
		return r.RemoteAddr
	}
	return "unknown"
}
func (b *backend) authorized(r *http.Request, session bool) bool {
	t := bearer(r)
	if t == "" {
		return false
	}
	if b.token != "" && subtle.ConstantTimeCompare([]byte(t), []byte(b.token)) == 1 {
		return true
	}
	if !session {
		return false
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	if exp, ok := b.sessions[t]; ok {
		if exp > float64(b.now().UnixMilli())/1000 {
			return true
		}
		delete(b.sessions, t)
		b.dirty["sessions.json"] = true
	}
	return false
}
func lockedResponse(w http.ResponseWriter, retry int) {
	w.Header().Set("Retry-After", strconv.Itoa(retry))
	send(w, 429, map[string]any{"ok": false, "error": "too_many_attempts", "locked": true, "retryAfterSec": retry, "remainingAttempts": 0, "maxAttempts": 5})
}
func (b *backend) login(w http.ResponseWriter, r *http.Request) {
	ip := clientIP(r)
	now := float64(b.now().UnixMilli()) / 1000
	b.mu.RLock()
	until := b.attempts.GlobalLockedUntil
	if rec := b.attempts.IPs[ip]; rec != nil {
		until = math.Max(until, rec.LockedUntil)
	}
	b.mu.RUnlock()
	if until > now {
		lockedResponse(w, max(1, int(math.Ceil(until-now))))
		return
	}
	data, err := readBody(w, r)
	if err != nil {
		send(w, 400, map[string]any{"ok": false, "error": "invalid_json"})
		return
	}
	if !verifyPassword(pyString(or(data["password"], "")), b.passwordHash) {
		b.sleep(450 * time.Millisecond)
		now = float64(b.now().UnixMilli()) / 1000
		b.mu.Lock()
		rec := b.attempts.IPs[ip]
		if rec == nil {
			boundMap(b.attempts.IPs, 4096)
			rec = &ipAttempt{}
			b.attempts.IPs[ip] = rec
		}
		rec.Fails = append(recent(rec.Fails, now-900), now)
		n := len(rec.Fails)
		b.attempts.GlobalFails = append(recent(b.attempts.GlobalFails, now-900), now)
		locked := false
		if n >= 5 {
			rec.LockedUntil = now + 900
			rec.Fails = []float64{}
			locked = true
		}
		if len(b.attempts.GlobalFails) >= 20 {
			b.attempts.GlobalLockedUntil = now + 900
			b.attempts.GlobalFails = []float64{}
			locked = true
		}
		b.dirty["auth_attempts.json"] = true
		b.mu.Unlock()
		if locked {
			lockedResponse(w, 900)
		} else {
			send(w, 401, map[string]any{"ok": false, "error": "invalid_password", "locked": false, "remainingAttempts": 5 - n, "maxAttempts": 5})
		}
		return
	}
	var raw [32]byte
	if _, err := rand.Read(raw[:]); err != nil {
		send(w, 500, map[string]any{"error": "internal error"})
		return
	}
	tok := base64.RawURLEncoding.EncodeToString(raw[:])
	now = float64(b.now().UnixMilli()) / 1000
	b.mu.Lock()
	delete(b.attempts.IPs, ip)
	b.dirty["auth_attempts.json"] = true
	b.pruneSessions(now)
	b.sessions[tok] = now + 30*86400
	b.pruneSessions(now)
	b.dirty["sessions.json"] = true
	b.mu.Unlock()
	send(w, 200, map[string]any{"ok": true, "token": tok, "expiresInSec": 30 * 86400})
}
