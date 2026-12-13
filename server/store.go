package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
)

type ipAttempt struct {
	Fails       []float64 `json:"fails"`
	LockedUntil float64   `json:"lockedUntil"`
}
type attempts struct {
	IPs               map[string]*ipAttempt `json:"ips"`
	GlobalFails       []float64             `json:"globalFails"`
	GlobalLockedUntil float64               `json:"globalLockedUntil"`
}
type backend struct {
	mu                       sync.RWMutex
	flushMu                  sync.Mutex
	dir, token, passwordHash string
	musicDir                 string
	state                    map[string]any
	fragments                []map[string]any
	sparks                   map[string]any
	sessions                 map[string]float64
	attempts                 attempts
	sparkRate                map[string]float64
	fragmentJSON, sparkJSON  []byte
	musicJSON                []byte
	musicCachedAt            time.Time
	dirty                    map[string]bool
	now                      func() time.Time
	sleep                    func(time.Duration)
	stop, done               chan struct{}
	closeOnce                sync.Once
	closeErr                 error
}

func encode(v any) []byte {
	var b bytes.Buffer
	e := json.NewEncoder(&b)
	e.SetEscapeHTML(false)
	if err := e.Encode(v); err != nil {
		panic(err)
	}
	return bytes.TrimSuffix(b.Bytes(), []byte("\n"))
}

// Decode into a fresh value so a saved object replaces the fallback, as in Python.
func load[T any](path string, v *T) {
	data, err := os.ReadFile(path)
	if err != nil {
		return
	}
	var loaded T
	if json.Unmarshal(data, &loaded) == nil {
		*v = loaded
	}
}
func newBackend(dir, token, hash string) (*backend, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	b := &backend{
		dir: dir, token: token, passwordHash: hash,
		state: map[string]any{
			"activity": "离线", "app": nil, "music": nil, "battery": nil,
			"charging": nil, "idleSec": 0, "manualText": nil, "manualUntil": 0, "updatedAt": 0,
		},
		fragments: []map[string]any{}, sparks: map[string]any{"count": 0},
		sessions:  map[string]float64{},
		attempts:  attempts{IPs: map[string]*ipAttempt{}, GlobalFails: []float64{}},
		sparkRate: map[string]float64{}, dirty: map[string]bool{},
		now: time.Now, sleep: time.Sleep,
		stop: make(chan struct{}), done: make(chan struct{}),
	}
	load(filepath.Join(dir, "state.json"), &b.state)
	load(filepath.Join(dir, "fragments.json"), &b.fragments)
	load(filepath.Join(dir, "sparks.json"), &b.sparks)
	load(filepath.Join(dir, "sessions.json"), &b.sessions)
	load(filepath.Join(dir, "auth_attempts.json"), &b.attempts)
	if b.state == nil {
		b.state = map[string]any{}
	}
	if b.fragments == nil {
		b.fragments = []map[string]any{}
	}
	if b.sparks == nil {
		b.sparks = map[string]any{"count": 0}
	}
	if b.sessions == nil {
		b.sessions = map[string]float64{}
	}
	if b.attempts.IPs == nil {
		b.attempts.IPs = map[string]*ipAttempt{}
	}
	if b.attempts.GlobalFails == nil {
		b.attempts.GlobalFails = []float64{}
	}
	b.cacheFragments()
	b.cacheSparks()
	for _, name := range []string{"fragments.json", "sparks.json"} {
		if _, err := os.Stat(filepath.Join(dir, name)); os.IsNotExist(err) {
			b.dirty[name] = true
		}
	}
	go b.writer()
	return b, nil
}
func (b *backend) cacheFragments() {
	n := len(b.fragments)
	if n > 30 {
		n = 30
	}
	b.fragmentJSON = encode(map[string]any{"fragments": b.fragments[:n]})
}
func (b *backend) cacheSparks() {
	b.sparkJSON = encode(map[string]any{"count": integer(b.sparks["count"])})
}
func (b *backend) flush() error {
	b.flushMu.Lock()
	defer b.flushMu.Unlock()
	b.mu.Lock()
	pending := map[string][]byte{}
	values := map[string]any{"state.json": b.state, "fragments.json": b.fragments, "sparks.json": b.sparks, "sessions.json": b.sessions, "auth_attempts.json": b.attempts}
	for name := range b.dirty {
		pending[name] = encode(values[name])
		delete(b.dirty, name)
	}
	b.mu.Unlock()
	var result error
	for name, data := range pending {
		mode := os.FileMode(0644)
		if name == "sessions.json" || name == "auth_attempts.json" {
			mode = 0600
		}
		if err := atomicWrite(filepath.Join(b.dir, name), data, mode); err != nil {
			b.mu.Lock()
			b.dirty[name] = true
			b.mu.Unlock()
			result = fmt.Errorf("persist %s: %w", name, err)
		}
	}
	return result
}
func atomicWrite(path string, data []byte, mode os.FileMode) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".status-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if err = f.Chmod(mode); err == nil {
		_, err = f.Write(data)
	}
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), path)
}
func (b *backend) writer() {
	defer close(b.done)
	tick := time.NewTicker(500 * time.Millisecond)
	defer tick.Stop()
	cleanup := time.NewTicker(time.Minute)
	defer cleanup.Stop()
	for {
		select {
		case <-tick.C:
			if err := b.flush(); err != nil {
				log.Print(err)
			}
		case <-cleanup.C:
			b.mu.Lock()
			b.cleanup(float64(b.now().UnixMilli()) / 1000)
			b.mu.Unlock()
		case <-b.stop:
			b.closeErr = b.flush()
			return
		}
	}
}
func (b *backend) close() error {
	b.closeOnce.Do(func() { close(b.stop) })
	<-b.done
	return b.closeErr
}
func recent(ts []float64, cutoff float64) []float64 {
	out := []float64{}
	for _, t := range ts {
		if t > cutoff {
			out = append(out, t)
		}
	}
	return out
}
func (b *backend) pruneSessions(now float64) {
	for t, e := range b.sessions {
		if e <= now {
			delete(b.sessions, t)
		}
	}
	if len(b.sessions) > 20 {
		keys := make([]string, 0, len(b.sessions))
		for t := range b.sessions {
			keys = append(keys, t)
		}
		sort.Slice(keys, func(i, j int) bool { return b.sessions[keys[i]] > b.sessions[keys[j]] })
		for _, t := range keys[20:] {
			delete(b.sessions, t)
		}
	}
}
func (b *backend) cleanup(now float64) {
	for ip, t := range b.sparkRate {
		if t < now-1 {
			delete(b.sparkRate, ip)
		}
	}
	for ip, r := range b.attempts.IPs {
		if r == nil {
			delete(b.attempts.IPs, ip)
			continue
		}
		r.Fails = recent(r.Fails, now-900)
		if len(r.Fails) == 0 && r.LockedUntil <= now {
			delete(b.attempts.IPs, ip)
		}
	}
	b.attempts.GlobalFails = recent(b.attempts.GlobalFails, now-900)
	b.pruneSessions(now)
	b.dirty["auth_attempts.json"] = true
	b.dirty["sessions.json"] = true
}

// Hard bounds also apply between cleanup ticks during bursts of distinct clients.
func boundMap[V any](m map[string]V, max int) {
	if len(m) >= max {
		for k := range m {
			delete(m, k)
			break
		}
	}
}
