package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestMusicEndpointAutoScanAndPlaylist(t *testing.T) {
	b, clock := fixture(t)
	defer b.close()

	musicDir := t.TempDir()
	b.musicDir = musicDir

	getMusic := func() []musicTrack {
		req := httptest.NewRequest(http.MethodGet, "/api/music", nil)
		rec := httptest.NewRecorder()
		b.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
		var out struct {
			Tracks []musicTrack `json:"tracks"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Fatalf("invalid json: %v", err)
		}
		return out.Tracks
	}

	if tracks := getMusic(); len(tracks) != 0 {
		t.Fatalf("expected empty tracks, got %d", len(tracks))
	}

	// Add sample files and advance clock beyond cache TTL
	for _, name := range []string{
		"01 - Ave Mujica - KiLLKiSS.mp3",
		"01 - Ave Mujica - KiLLKiSS.jpg",
		"01 - Ave Mujica - KiLLKiSS.lrc",
		"夜曲.flac",
		".hidden.mp3",
		"README.txt",
	} {
		if err := os.WriteFile(filepath.Join(musicDir, name), []byte("stub"), 0644); err != nil {
			t.Fatal(err)
		}
	}

	clock.Add(6000)
	tracks := getMusic()
	if len(tracks) != 2 {
		t.Fatalf("expected 2 tracks, got %+v", tracks)
	}
	if tracks[0].Artist != "Ave Mujica" || tracks[0].Title != "KiLLKiSS" {
		t.Fatalf("unexpected parsed metadata: %+v", tracks[0])
	}
	if tracks[0].Cover == "" || tracks[0].Lyrics == "" {
		t.Fatalf("expected cover and lyrics to match: %+v", tracks[0])
	}
	if tracks[1].Title != "夜曲" || tracks[1].Artist != "" {
		t.Fatalf("unexpected second track: %+v", tracks[1])
	}

	// Custom playlist.json override
	pl := `[{"file":"夜曲.flac","title":"夜曲（自定义）","artist":"周杰伦"}]`
	if err := os.WriteFile(filepath.Join(musicDir, "playlist.json"), []byte(pl), 0644); err != nil {
		t.Fatal(err)
	}
	clock.Add(6000)
	tracks = getMusic()
	if len(tracks) != 1 || tracks[0].Title != "夜曲（自定义）" || tracks[0].Artist != "周杰伦" {
		t.Fatalf("playlist override failed: %+v", tracks)
	}
}
