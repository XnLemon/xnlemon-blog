package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

type musicTrack struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	Artist string `json:"artist,omitempty"`
	URL    string `json:"url"`
	Cover  string `json:"cover,omitempty"`
	Lyrics string `json:"lyrics,omitempty"`
}

type playlistEntry struct {
	File   string `json:"file"`
	Title  string `json:"title"`
	Artist string `json:"artist"`
	Cover  string `json:"cover"`
	Lyrics string `json:"lyrics"`
}

var audioExts = map[string]bool{
	".mp3":  true,
	".m4a":  true,
	".ogg":  true,
	".flac": true,
	".wav":  true,
	".aac":  true,
	".opus": true,
}

var coverExts = []string{".jpg", ".jpeg", ".png", ".webp"}

const musicCacheTTL = 5 * time.Second

func parseTrackName(filename string) (title, artist string) {
	base := strings.TrimSuffix(filename, filepath.Ext(filename))
	base = strings.TrimSpace(base)
	// Strip optional leading track number like "01 - ", "01. ", "01_"
	if len(base) >= 3 && base[0] >= '0' && base[0] <= '9' {
		i := 0
		for i < len(base) && base[i] >= '0' && base[i] <= '9' {
			i++
		}
		rest := strings.TrimSpace(base[i:])
		if strings.HasPrefix(rest, "-") || strings.HasPrefix(rest, ".") || strings.HasPrefix(rest, "_") {
			trimmed := strings.TrimSpace(rest[1:])
			if trimmed != "" {
				base = trimmed
			}
		}
	}
	if idx := strings.Index(base, " - "); idx > 0 {
		a := strings.TrimSpace(base[:idx])
		t := strings.TrimSpace(base[idx+3:])
		if a != "" && t != "" {
			return t, a
		}
	}
	return base, ""
}

func scanMusicDir(dir string) []musicTrack {
	if dir == "" {
		return []musicTrack{}
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return []musicTrack{}
	}

	files := make(map[string]bool, len(entries))
	audioNames := make([]string, 0, len(entries))
	for _, ent := range entries {
		if ent.IsDir() || strings.HasPrefix(ent.Name(), ".") {
			continue
		}
		name := ent.Name()
		files[name] = true
		if audioExts[strings.ToLower(filepath.Ext(name))] {
			audioNames = append(audioNames, name)
		}
	}

	findCover := func(audioName string) string {
		stem := strings.TrimSuffix(audioName, filepath.Ext(audioName))
		for _, ext := range coverExts {
			if files[stem+ext] {
				return "/music/" + url.PathEscape(stem+ext)
			}
		}
		return ""
	}

	findLyrics := func(audioName string) string {
		stem := strings.TrimSuffix(audioName, filepath.Ext(audioName))
		for _, ext := range []string{".lrc", ".LRC"} {
			if files[stem+ext] {
				return "/music/" + url.PathEscape(stem+ext)
			}
		}
		return ""
	}

	// Optional playlist.json overrides order and display metadata
	if raw, err := os.ReadFile(filepath.Join(dir, "playlist.json")); err == nil {
		var custom []playlistEntry
		if json.Unmarshal(raw, &custom) == nil && len(custom) > 0 {
			tracks := make([]musicTrack, 0, len(custom))
			for _, item := range custom {
				name := filepath.Base(strings.TrimSpace(item.File))
				if name == "" || name == "." || !files[name] || !audioExts[strings.ToLower(filepath.Ext(name))] {
					continue
				}
				title, artist := parseTrackName(name)
				if strings.TrimSpace(item.Title) != "" {
					title = strings.TrimSpace(item.Title)
				}
				if strings.TrimSpace(item.Artist) != "" {
					artist = strings.TrimSpace(item.Artist)
				}
				cover := findCover(name)
				if c := filepath.Base(strings.TrimSpace(item.Cover)); c != "" && c != "." && files[c] {
					cover = "/music/" + url.PathEscape(c)
				}
				lyrics := findLyrics(name)
				if l := filepath.Base(strings.TrimSpace(item.Lyrics)); l != "" && l != "." && files[l] {
					lyrics = "/music/" + url.PathEscape(l)
				}
				tracks = append(tracks, musicTrack{
					ID:     name,
					Title:  title,
					Artist: artist,
					URL:    "/music/" + url.PathEscape(name),
					Cover:  cover,
					Lyrics: lyrics,
				})
			}
			return tracks
		}
	}

	sort.Slice(audioNames, func(i, j int) bool {
		return strings.ToLower(audioNames[i]) < strings.ToLower(audioNames[j])
	})

	tracks := make([]musicTrack, 0, len(audioNames))
	for _, name := range audioNames {
		title, artist := parseTrackName(name)
		tracks = append(tracks, musicTrack{
			ID:     name,
			Title:  title,
			Artist: artist,
			URL:    "/music/" + url.PathEscape(name),
			Cover:  findCover(name),
			Lyrics: findLyrics(name),
		})
	}
	return tracks
}

func (b *backend) music(w http.ResponseWriter) {
	now := b.now()
	b.mu.RLock()
	cached := b.musicJSON
	fresh := len(cached) > 0 && now.Sub(b.musicCachedAt) < musicCacheTTL
	dir := b.musicDir
	b.mu.RUnlock()
	if fresh {
		sendBytes(w, 200, cached)
		return
	}

	tracks := scanMusicDir(dir)
	body := encode(map[string]any{"tracks": tracks})

	b.mu.Lock()
	b.musicJSON = body
	b.musicCachedAt = now
	b.mu.Unlock()
	sendBytes(w, 200, body)
}
