package main

import (
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

const pythonHash = "pbkdf2_sha256:200000:00112233445566778899aabbccddeeff:8a55b2e2d86304be86313ea705a39cd8c3b7a892b3c8d6655b28efe04934eea6"

func fixture(t *testing.T) (*backend, *atomic.Int64) {
	t.Helper()
	b, err := newBackend(t.TempDir(), "reporter", pythonHash)
	if err != nil {
		t.Fatal(err)
	}
	clock := &atomic.Int64{}
	clock.Store(1800000000000)
	b.now = func() time.Time { return time.UnixMilli(clock.Load()) }
	b.sleep = func(d time.Duration) {
		if d != 450*time.Millisecond {
			t.Errorf("delay %v", d)
		}
	}
	t.Cleanup(func() {
		if err := b.close(); err != nil {
			t.Error(err)
		}
	})
	return b, clock
}
func request(t *testing.T, b *backend, method, path, body, token, ip string) (*httptest.ResponseRecorder, map[string]any) {
	t.Helper()
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	if ip != "" {
		r.Header.Set("CF-Connecting-IP", ip)
	}
	w := httptest.NewRecorder()
	b.ServeHTTP(w, r)
	v := map[string]any{}
	if w.Code != 204 {
		if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil {
			t.Fatalf("%s: %v", w.Body, err)
		}
	}
	if w.Header().Get("Cache-Control") != "no-store, max-age=0" || w.Header().Get("Access-Control-Allow-Origin") != "*" {
		t.Fatal("missing response headers")
	}
	return w, v
}
func code(t *testing.T, w *httptest.ResponseRecorder, want int) {
	t.Helper()
	if w.Code != want {
		t.Fatalf("code %d want %d: %s", w.Code, want, w.Body)
	}
}
func loginToken(t *testing.T, b *backend, ip string) string {
	t.Helper()
	w, v := request(t, b, "POST", "/api/auth/login", `{"password":"密钥<owner>"}`, "", ip)
	code(t, w, 200)
	if v["expiresInSec"] != float64(2592000) {
		t.Fatal(v)
	}
	return v["token"].(string)
}
func TestPBKDF2Compatibility(t *testing.T) {
	for _, v := range []struct {
		n    int
		hash string
	}{{1, "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b"}, {2, "ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43"}, {4096, "c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a"}} {
		if got := hex.EncodeToString(pbkdf2([]byte("password"), []byte("salt"), v.n)); got != v.hash {
			t.Fatalf("vector %d: %s", v.n, got)
		}
	}
	salt, _ := hex.DecodeString("00112233445566778899aabbccddeeff")
	generated := fmt.Sprintf("pbkdf2_sha256:200000:%x:%x", salt, pbkdf2([]byte("密钥<owner>"), salt, 200000))
	if generated != pythonHash || !verifyPassword("密钥<owner>", generated) || verifyPassword("wrong", generated) {
		t.Fatal("Python hash mismatch")
	}
	for _, s := range []string{"", "bad", "pbkdf2_sha256:0:00:00", "pbkdf2_sha256:x:00:00", "pbkdf2_sha256:1:xx:00", "pbkdf2_sha256:1:00:xx"} {
		if verifyPassword("x", s) {
			t.Fatal(s)
		}
	}
}
func TestStatus(t *testing.T) {
	b, clock := fixture(t)
	w, v := request(t, b, "GET", "/api/status/?ignored=1", "", "", "")
	code(t, w, 200)
	want := map[string]any{"presence": "offline", "online": false, "away": false, "activity": "离线", "app": nil, "music": nil, "battery": nil, "charging": nil, "idleSec": float64(0), "manual": false, "updatedAt": float64(0), "ageSec": float64(999999)}
	if string(encode(v)) != string(encode(want)) {
		t.Fatalf("%v", v)
	}
	w, _ = request(t, b, "POST", "/api/status", `{}`, "", "")
	code(t, w, 401)
	w, _ = request(t, b, "POST", "/api/status", `{"activity":"<编程>","app":"Editor","music":{"title":"曲"},"battery":88,"charging":false,"idleSec":600}`, "reporter", "")
	code(t, w, 200)
	w, v = request(t, b, "GET", "/api/status", "", "", "")
	if v["presence"] != "away" || !strings.Contains(w.Body.String(), "<编程>") {
		t.Fatal(v)
	}
	clock.Add(180000)
	_, v = request(t, b, "GET", "/api/status", "", "", "")
	if v["presence"] != "offline" || v["music"] != nil {
		t.Fatal(v)
	}
	w, _ = request(t, b, "POST", "/api/status", `{"manualText":"`+strings.Repeat("猫", 90)+`","manualMinutes":1,"activity":"ignored"}`, "reporter", "")
	code(t, w, 200)
	_, v = request(t, b, "GET", "/api/status", "", "", "")
	if v["presence"] != "manual" || v["app"] != nil || len([]rune(v["activity"].(string))) != 80 {
		t.Fatal(v)
	}
	clock.Add(60000)
	_, v = request(t, b, "GET", "/api/status", "", "", "")
	if v["manual"] != false {
		t.Fatal(v)
	}
	request(t, b, "POST", "/api/status", `{"manualText":"忙"}`, "reporter", "")
	request(t, b, "POST", "/api/status", `{"clearManual":true,"idleSec":0}`, "reporter", "")
	_, v = request(t, b, "GET", "/api/status", "", "", "")
	if v["presence"] != "online" || v["activity"] != "<编程>" {
		t.Fatal(v)
	}
	for _, body := range []string{"{", strings.Repeat("x", 16385)} {
		w, _ = request(t, b, "POST", "/api/status", body, "reporter", "")
		code(t, w, 400)
	}
}
func TestFragmentsAndSessions(t *testing.T) {
	b, clock := fixture(t)
	token := loginToken(t, b, "owner")
	w, _ := request(t, b, "POST", "/api/auth/verify", "", token, "")
	code(t, w, 200)
	w, _ = request(t, b, "POST", "/api/status", "{}", token, "")
	code(t, w, 401)
	for _, p := range []string{"/api/fragments", "/api/fragments/nope"} {
		method := "POST"
		if strings.HasSuffix(p, "nope") {
			method = "DELETE"
		}
		w, _ = request(t, b, method, p, `{}`, "", "")
		code(t, w, 401)
	}
	for _, body := range []string{`{}`, `{"text":"   "}`} {
		w, _ = request(t, b, "POST", "/api/fragments", body, token, "")
		code(t, w, 400)
	}
	w, v := request(t, b, "POST", "/api/fragments/", `{"text":"  `+strings.Repeat("猫", 501)+`  ","tag":"`+strings.Repeat("标", 17)+`"}`, token, "")
	code(t, w, 201)
	f := v["fragment"].(map[string]any)
	if len([]rune(f["text"].(string))) != 500 || len([]rune(f["tag"].(string))) != 16 || f["date"] != clockTime(clock).In(time.FixedZone("CST", 28800)).Format("2006.01.02 15:04") {
		t.Fatal(f)
	}
	w, _ = request(t, b, "DELETE", "/api/fragments/"+f["id"].(string)+"/?x=1", "", token, "")
	code(t, w, 200)
	w, _ = request(t, b, "DELETE", "/api/fragments/missing", "", token, "")
	code(t, w, 404)
	for i := 0; i < 55; i++ {
		clock.Add(1)
		request(t, b, "POST", "/api/fragments", `{"text":"hi","tag":" "}`, "reporter", "")
	}
	_, v = request(t, b, "GET", "/api/fragments", "", "", "")
	if len(v["fragments"].([]any)) != 30 || len(b.fragments) != 50 || b.fragments[0]["tag"] != "此刻" {
		t.Fatal("fragment cap/default")
	}
	w, _ = request(t, b, "POST", "/api/auth/logout", "", token, "")
	code(t, w, 200)
	w, _ = request(t, b, "POST", "/api/auth/verify", "", token, "")
	code(t, w, 401)
	w, _ = request(t, b, "POST", "/api/auth/logout", "", "", "")
	code(t, w, 200)
	w, _ = request(t, b, "POST", "/api/auth/verify", "", "reporter", "")
	code(t, w, 200)
	token = loginToken(t, b, "owner")
	clock.Add(30 * 86400 * 1000)
	w, _ = request(t, b, "POST", "/api/auth/verify", "", token, "")
	code(t, w, 401)
	for i := 0; i < 22; i++ {
		clock.Add(1)
		loginToken(t, b, "owner")
	}
	if len(b.sessions) != 20 {
		t.Fatal(len(b.sessions))
	}
}
func clockTime(c *atomic.Int64) time.Time { return time.UnixMilli(c.Load()) }
func TestLockout(t *testing.T) {
	b, clock := fixture(t)
	for i := 1; i <= 5; i++ {
		w, v := request(t, b, "POST", "/api/auth/login", `{"password":"bad"}`, "", "ip")
		if i < 5 {
			code(t, w, 401)
			if v["remainingAttempts"] != float64(5-i) {
				t.Fatal(v)
			}
		} else {
			code(t, w, 429)
			if w.Header().Get("Retry-After") != "900" || v["locked"] != true {
				t.Fatal(v)
			}
		}
	}
	w, _ := request(t, b, "POST", "/api/auth/login", `{"password":"密钥<owner>"}`, "", "ip")
	code(t, w, 429)
	clock.Add(900000)
	loginToken(t, b, "ip")
	// Success clears only the per-IP failures, not global failures.
	for i := 0; i < 20; i++ {
		w, _ = request(t, b, "POST", "/api/auth/login", `{}`, "", fmt.Sprint(i))
		if i < 19 {
			code(t, w, 401)
		} else {
			code(t, w, 429)
		}
	}
	w, _ = request(t, b, "POST", "/api/auth/login", `{"password":"密钥<owner>"}`, "", "fresh")
	code(t, w, 429)
	clock.Add(900000)
	w, _ = request(t, b, "POST", "/api/auth/login", "{", "", "fresh")
	code(t, w, 400)
	request(t, b, "POST", "/api/auth/login", `{}`, "", "fresh")
	loginToken(t, b, "fresh")
	if _, ok := b.attempts.IPs["fresh"]; ok {
		t.Fatal("success did not clear attempts")
	}
}
func TestSparksRoutesAndIPs(t *testing.T) {
	b, clock := fixture(t)
	_, v := request(t, b, "GET", "/api/sparks/", "", "", "")
	if v["count"] != float64(0) {
		t.Fatal(v)
	}
	for i := 0; i < 2; i++ {
		_, v = request(t, b, "POST", "/api/sparks/?x=1", "", "", "one")
		if v["count"] != float64(1) {
			t.Fatal(v)
		}
	}
	clock.Add(400)
	_, v = request(t, b, "POST", "/api/sparks", "", "", "one")
	if v["count"] != float64(2) {
		t.Fatal(v)
	}
	_, v = request(t, b, "POST", "/api/sparks", "", "", "two")
	if v["count"] != float64(3) {
		t.Fatal(v)
	}
	for _, method := range []string{"GET", "POST", "DELETE", "PUT"} {
		w, _ := request(t, b, method, "/missing", "", "", "")
		code(t, w, 404)
	}
	w, _ := request(t, b, "OPTIONS", "/anything", "", "", "")
	code(t, w, 204)
	if w.Body.Len() != 0 || w.Header().Get("Access-Control-Expose-Headers") != "Retry-After" {
		t.Fatal(w)
	}
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "[::1]:123"
	if clientIP(r) != "::1" {
		t.Fatal(clientIP(r))
	}
	r.Header.Set("X-Real-IP", " real ")
	if clientIP(r) != "real" {
		t.Fatal(clientIP(r))
	}
	r.Header.Set("CF-Connecting-IP", " cf ")
	if clientIP(r) != "cf" {
		t.Fatal(clientIP(r))
	}
}
func TestPersistenceAndConcurrency(t *testing.T) {
	b, _ := fixture(t)
	token := loginToken(t, b, "owner")
	request(t, b, "POST", "/api/status", `{"activity":"编程"}`, "reporter", "")
	request(t, b, "POST", "/api/fragments", `{"text":"persist"}`, token, "")
	request(t, b, "POST", "/api/auth/login", `{}`, "", "bad")
	var wg sync.WaitGroup
	for i := 0; i < 40; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			request(t, b, "POST", "/api/sparks", "", "", fmt.Sprint(i))
			request(t, b, "GET", "/api/fragments", "", "", "")
		}(i)
	}
	wg.Wait()
	deadline := time.Now().Add(3 * time.Second)
	for {
		if _, err := os.Stat(filepath.Join(b.dir, "state.json")); err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("async flush overdue")
		}
		time.Sleep(20 * time.Millisecond)
	}
	if err := b.close(); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"state.json", "fragments.json", "sparks.json", "sessions.json", "auth_attempts.json"} {
		data, err := os.ReadFile(filepath.Join(b.dir, name))
		if err != nil || !json.Valid(data) {
			t.Fatalf("%s: %v", name, err)
		}
		if name == "sessions.json" || name == "auth_attempts.json" {
			s, _ := os.Stat(filepath.Join(b.dir, name))
			if s.Mode().Perm() != 0600 {
				t.Fatal(s.Mode())
			}
		}
	}
	restored, err := newBackend(b.dir, "reporter", pythonHash)
	if err != nil {
		t.Fatal(err)
	}
	defer restored.close()
	restored.now = b.now
	w, _ := request(t, restored, "POST", "/api/auth/verify", "", token, "")
	code(t, w, 200)
	_, v := request(t, restored, "GET", "/api/sparks", "", "", "")
	if v["count"] != float64(40) {
		t.Fatal(v)
	}
	if restored.state["activity"] != "编程" || len(restored.fragments) != 1 || len(restored.attempts.IPs) != 1 {
		t.Fatal("migration mismatch")
	}
	b.mu.Lock()
	for i := 0; i < 5000; i++ {
		boundMap(b.sparkRate, 4096)
		b.sparkRate[fmt.Sprint(i)] = 1
		boundMap(b.attempts.IPs, 4096)
		b.attempts.IPs[fmt.Sprint(i)] = &ipAttempt{Fails: []float64{1}}
	}
	if len(b.sparkRate) > 4096 || len(b.attempts.IPs) > 4096 {
		t.Fatal("unbounded maps")
	}
	b.cleanup(float64(b.now().UnixMilli())/1000 + 1000)
	if len(b.sparkRate) != 0 || len(b.attempts.IPs) != 0 {
		t.Fatal("cleanup")
	}
	b.mu.Unlock()
}

func TestLoadedDataAndValidation(t *testing.T) {
	dir := t.TempDir()
	for name, body := range map[string]string{
		"state.json":         `{"app":"Saved"}`,
		"fragments.json":     `[{"id":"old","text":"旧","tag":"此刻","date":"2026.01.01 00:00"}]`,
		"sparks.json":        `{"count":7}`,
		"sessions.json":      `{"saved":9999999999}`,
		"auth_attempts.json": `{"ips":{"locked":{"fails":[],"lockedUntil":9999999999}},"globalFails":[],"globalLockedUntil":0}`,
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}
	b, err := newBackend(dir, "reporter", pythonHash)
	if err != nil {
		t.Fatal(err)
	}
	defer b.close()
	// Removing the files cannot affect reads or session authorization.
	for _, name := range []string{"state.json", "fragments.json", "sparks.json", "sessions.json", "auth_attempts.json"} {
		if err := os.Remove(filepath.Join(dir, name)); err != nil {
			t.Fatal(err)
		}
	}
	_, v := request(t, b, "GET", "/api/status", "", "", "")
	if v["activity"] != "正在电脑前" || v["app"] != "Saved" {
		t.Fatal(v)
	}
	_, v = request(t, b, "GET", "/api/fragments", "", "", "")
	if len(v["fragments"].([]any)) != 1 {
		t.Fatal(v)
	}
	_, v = request(t, b, "GET", "/api/sparks", "", "", "")
	if v["count"] != float64(7) {
		t.Fatal(v)
	}
	w, _ := request(t, b, "POST", "/api/auth/verify", "", "saved", "")
	code(t, w, 200)
	w, _ = request(t, b, "POST", "/api/auth/login", `{"password":"密钥<owner>"}`, "", "locked")
	code(t, w, 429)
	for _, path := range []string{"/api/status", "/api/fragments", "/api/auth/login"} {
		for _, body := range []string{"{", "null", "[]", strings.Repeat(" ", 16385), `{} {}`} {
			w, _ = request(t, b, "POST", path, body, "reporter", "fresh")
			code(t, w, 400)
		}
	}
	for _, header := range []string{"reporter", "bearer reporter", "Bearer ", "Bearer invalid"} {
		r := httptest.NewRequest("POST", "/api/auth/verify", nil)
		r.Header.Set("Authorization", header)
		if b.authorized(r, true) {
			t.Fatal(header)
		}
	}
	b.token = ""
	r := httptest.NewRequest("POST", "/api/status", nil)
	r.Header.Set("Authorization", "Bearer reporter")
	if b.authorized(r, false) {
		t.Fatal("empty configured token authorized")
	}
}

func TestAttemptWindowAndRetryRounding(t *testing.T) {
	b, clock := fixture(t)
	for i := 0; i < 4; i++ {
		request(t, b, "POST", "/api/auth/login", `{}`, "", "ip")
	}
	clock.Add(900000)
	w, v := request(t, b, "POST", "/api/auth/login", `{}`, "", "ip")
	code(t, w, 401)
	if v["remainingAttempts"] != float64(4) {
		t.Fatal(v)
	}
	for i := 0; i < 4; i++ {
		request(t, b, "POST", "/api/auth/login", `{}`, "", "ip")
	}
	clock.Add(1001)
	w, v = request(t, b, "POST", "/api/auth/login", `{}`, "", "ip")
	code(t, w, 429)
	if w.Header().Get("Retry-After") != "899" || v["retryAfterSec"] != float64(899) {
		t.Fatal(v)
	}
}
