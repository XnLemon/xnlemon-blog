package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}
func run() error {
	state := os.Getenv("STATE_FILE")
	if state == "" {
		state = "/opt/xnlemon-status/state.json"
	}
	dir := filepath.Dir(state)
	if dir == "." {
		dir = "/opt/xnlemon-status"
	}
	b, err := newBackend(dir, os.Getenv("STATUS_TOKEN"), os.Getenv("OWNER_PASSWORD_HASH"))
	if err != nil {
		return err
	}
	musicDir := os.Getenv("MUSIC_DIR")
	if musicDir == "" {
		musicDir = "/var/www/music"
	}
	b.musicDir = musicDir
	port := os.Getenv("PORT")
	if port == "" {
		port = "8095"
	}
	srv := &http.Server{Addr: "127.0.0.1:" + port, Handler: b, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 << 10}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	result := make(chan error, 1)
	go func() { result <- srv.ListenAndServe() }()
	select {
	case err = <-result:
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 35*time.Second)
		err = srv.Shutdown(shutdown)
		cancel()
		if err != nil {
			_ = srv.Close()
		}
	}
	flushErr := b.close()
	if err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return flushErr
}
