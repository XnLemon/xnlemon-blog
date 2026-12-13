package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"
)

func truth(v any) bool {
	switch x := v.(type) {
	case nil:
		return false
	case bool:
		return x
	case string:
		return x != ""
	case float64:
		return x != 0
	case int:
		return x != 0
	case int64:
		return x != 0
	case []any:
		return len(x) > 0
	case map[string]any:
		return len(x) > 0
	}
	return true
}
func or(v, fallback any) any {
	if truth(v) {
		return v
	}
	return fallback
}
func pyString(v any) string {
	switch x := v.(type) {
	case string:
		return x
	case bool:
		if x {
			return "True"
		}
		return "False"
	case nil:
		return "None"
	}
	return fmt.Sprint(v)
}
func integer(v any) int64 {
	switch x := v.(type) {
	case float64:
		return int64(x)
	case int:
		return int64(x)
	case int64:
		return x
	case bool:
		if x {
			return 1
		}
	case string:
		n, _ := strconv.ParseInt(x, 10, 64)
		return n
	}
	return 0
}
func truncate(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}
func sendBytes(w http.ResponseWriter, code int, body []byte) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
	w.Header().Set("Access-Control-Expose-Headers", "Retry-After")
	w.Header().Set("Cache-Control", "no-store, max-age=0")
	if code != 204 {
		w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	}
	w.WriteHeader(code)
	if code != 204 {
		_, _ = w.Write(body)
	}
}
func send(w http.ResponseWriter, code int, v any) { sendBytes(w, code, encode(v)) }
func readBody(w http.ResponseWriter, r *http.Request) (map[string]any, error) {
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 16384))
	if err != nil {
		return nil, err
	}
	if len(raw) == 0 {
		return map[string]any{}, nil
	}
	var v map[string]any
	err = json.Unmarshal(raw, &v)
	if v == nil && err == nil {
		err = errors.New("expected object")
	}
	return v, err
}
func (b *backend) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimRight(strings.SplitN(r.RequestURI, "?", 2)[0], "/")
	if r.RequestURI == "" {
		path = strings.TrimRight(r.URL.Path, "/")
	}
	if r.Method == "OPTIONS" {
		send(w, 204, map[string]any{})
		return
	}
	if r.Method == "GET" {
		switch path {
		case "/api/status":
			b.status(w)
			return
		case "/api/fragments":
			b.mu.RLock()
			body := b.fragmentJSON
			b.mu.RUnlock()
			sendBytes(w, 200, body)
			return
		case "/api/sparks":
			b.mu.RLock()
			body := b.sparkJSON
			b.mu.RUnlock()
			sendBytes(w, 200, body)
			return
		case "/api/music":
			b.music(w)
			return
		}
	}
	if r.Method == "POST" {
		switch path {
		case "/api/auth/login":
			b.login(w, r)
			return
		case "/api/auth/logout":
			b.mu.Lock()
			delete(b.sessions, bearer(r))
			b.dirty["sessions.json"] = true
			b.mu.Unlock()
			send(w, 200, map[string]any{"ok": true})
			return
		case "/api/auth/verify":
			if !b.authorized(r, true) {
				send(w, 401, map[string]any{"ok": false, "error": "unauthorized"})
			} else {
				send(w, 200, map[string]any{"ok": true})
			}
			return
		case "/api/sparks":
			now := float64(b.now().UnixMilli()) / 1000
			ip := clientIP(r)
			b.mu.Lock()
			if now-b.sparkRate[ip] >= 0.4 {
				if _, ok := b.sparkRate[ip]; !ok {
					boundMap(b.sparkRate, 4096)
				}
				b.sparkRate[ip] = now
				b.sparks["count"] = integer(b.sparks["count"]) + 1
				b.cacheSparks()
				b.dirty["sparks.json"] = true
			}
			body := b.sparkJSON
			b.mu.Unlock()
			sendBytes(w, 200, body)
			return
		case "/api/status", "/api/fragments":
			if !b.authorized(r, path != "/api/status") {
				send(w, 401, map[string]any{"error": "unauthorized"})
				return
			}
			data, err := readBody(w, r)
			if err != nil {
				send(w, 400, map[string]any{"error": "invalid json"})
				return
			}
			if path == "/api/status" {
				b.updateStatus(w, data)
			} else {
				b.addFragment(w, data)
			}
			return
		}
	}
	if r.Method == "DELETE" && strings.HasPrefix(path, "/api/fragments/") {
		if !b.authorized(r, true) {
			send(w, 401, map[string]any{"error": "unauthorized"})
			return
		}
		id := strings.TrimPrefix(path, "/api/fragments/")
		b.mu.Lock()
		items := make([]map[string]any, 0, len(b.fragments))
		for _, f := range b.fragments {
			if f["id"] != id {
				items = append(items, f)
			}
		}
		deleted := len(items) < len(b.fragments)
		if deleted {
			b.fragments = items
			b.cacheFragments()
			b.dirty["fragments.json"] = true
		}
		b.mu.Unlock()
		if deleted {
			send(w, 200, map[string]any{"ok": true, "deleted": id})
		} else {
			send(w, 404, map[string]any{"error": "not found"})
		}
		return
	}
	send(w, 404, map[string]any{"error": "not found"})
}
func (b *backend) status(w http.ResponseWriter) {
	now := b.now().UnixMilli()
	b.mu.RLock()
	s := make(map[string]any, len(b.state))
	for k, v := range b.state {
		s[k] = v
	}
	b.mu.RUnlock()
	updated := integer(s["updatedAt"])
	age := int64(999999)
	if updated != 0 {
		age = max(0, int64(math.Floor(float64(now-updated)/1000)))
	}
	var manual any
	if integer(s["manualUntil"]) > now {
		manual = s["manualText"]
	}
	online := age < 180
	idle := integer(s["idleSec"])
	away := online && idle >= 600
	presence := "online"
	if truth(manual) {
		presence = "manual"
	} else if !online {
		presence = "offline"
	} else if away {
		presence = "away"
	}
	app := s["app"]
	if truth(manual) {
		app = nil
	}
	music := s["music"]
	if !online {
		music = nil
	}
	send(w, 200, map[string]any{"presence": presence, "online": online, "away": away, "activity": or(manual, or(s["activity"], "正在电脑前")), "app": app, "music": music, "battery": s["battery"], "charging": s["charging"], "idleSec": idle, "manual": truth(manual), "updatedAt": updated, "ageSec": age})
}
func (b *backend) updateStatus(w http.ResponseWriter, data map[string]any) {
	now := b.now().UnixMilli()
	b.mu.Lock()
	if truth(data["clearManual"]) {
		b.state["manualText"] = nil
		b.state["manualUntil"] = 0
	}
	if truth(data["manualText"]) {
		mins := max(int64(1), min(int64(1440), integer(or(data["manualMinutes"], 60))))
		b.state["manualText"] = truncate(pyString(data["manualText"]), 80)
		b.state["manualUntil"] = now + mins*60000
	} else {
		for _, k := range []string{"activity", "app", "music", "battery", "charging", "idleSec"} {
			if v, ok := data[k]; ok {
				b.state[k] = v
			}
		}
	}
	b.state["updatedAt"] = now
	b.dirty["state.json"] = true
	b.mu.Unlock()
	send(w, 200, map[string]any{"ok": true, "updatedAt": now})
}
func (b *backend) addFragment(w http.ResponseWriter, data map[string]any) {
	text := truncate(strings.TrimSpace(pyString(or(data["text"], ""))), 500)
	if text == "" {
		send(w, 400, map[string]any{"error": "empty text"})
		return
	}
	tag := truncate(strings.TrimSpace(pyString(or(data["tag"], "此刻"))), 16)
	if tag == "" {
		tag = "此刻"
	}
	now := b.now()
	item := map[string]any{"id": fmt.Sprintf("frag-%d", now.UnixMilli()), "text": text, "tag": tag, "date": now.In(time.FixedZone("CST", 8*3600)).Format("2006.01.02 15:04")}
	b.mu.Lock()
	b.fragments = append([]map[string]any{item}, b.fragments...)
	if len(b.fragments) > 50 {
		b.fragments = b.fragments[:50]
	}
	b.cacheFragments()
	b.dirty["fragments.json"] = true
	b.mu.Unlock()
	send(w, 201, map[string]any{"ok": true, "fragment": item})
}
