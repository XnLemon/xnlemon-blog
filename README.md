# xnlemon-blog

Personal static blog & digital garden for **XnLemon (`xnlemon.top`)** — zero build step, deep frosted-glass gray flat editorial layout, native HTML/SVG technical figures (`xnlemon-blog-figures`), interactive micro-widgets, live Mac presence, and authenticated cloud fragments.

## Structure

```text
xnlemon-blog/
├── index.html                   # Single-page entry + SVG arrowhead defs + modals
├── app.js                       # Hash routing (#post/<slug>, #about), live status, owner auth, ⌘K
├── styles/
│   ├── themes.css               # Deep frosted-glass gray palette + self-hosted Nunito/Inter/JetBrains Mono
│   ├── main.css                 # Flat cardless editorial layout & floating rounded pill header
│   └── figures.css              # Static HTML/SVG figure kit + interactive .xwidget styles
├── data/
│   └── content.js               # Published essays, About Me page, default fragments
├── widgets/
│   └── registry.js              # Interactive article micro-widgets (cordis-lifo, nekiro-rpc, ...)
├── assets/
│   ├── fonts/                   # Self-hosted variable .woff2 fonts (zero external CDN dependency)
│   ├── img/                     # Avatar
│   └── uploads/                 # Post covers & illustrations
├── scripts/
│   ├── mac-status-reporter.py   # Silent macOS LaunchAgent presence reporter (reads ~/.config/xnlemon-status/env)
│   ├── me-status.sh             # Manual status override CLI
│   ├── frag.sh                  # Authenticated cloud fragment CLI
│   ├── import-ghost.py          # One-time Ghost migration helper
│   └── upgrade-ascii-figures.py # ASCII <pre> -> HTML/SVG figure converter
└── .github/workflows/deploy.yml # Auto-deploy to server on PR merge into main
```

## Security Model (Zero Secrets in Git)

- **No tokens, passwords, or private keys** are stored in this repository.
- Owner Bearer Token lives strictly outside the repo:
  - Server: `/opt/xnlemon-status/.env` (`chmod 600`)
  - Local Mac: `~/.config/xnlemon-status/env` (`chmod 600`)
- Unpublished Ghost drafts and raw exports under `backup/` are gitignored.

## Auto-Deploy via GitHub Actions (PR Merge -> `main`)

Configure these **Repository Secrets** in GitHub (`Settings → Secrets and variables → Actions`):

| Secret | Value |
| :--- | :--- |
| `DEPLOY_HOST` | Server IP or domain |
| `DEPLOY_USER` | Dedicated deploy user or `root` |
| `DEPLOY_SSH_KEY` | Dedicated Ed25519 SSH private key (corresponding public key added to server `~/.ssh/authorized_keys`) |
| `DEPLOY_PATH` *(optional)* | Remote web root (defaults to `/var/www/blog`) |
| `DEPLOY_PORT` *(optional)* | SSH port (defaults to `22`) |

Merging any PR into `main` automatically syncs the static blog files (`index.html`, `app.js`, `styles/`, `data/`, `widgets/`, `assets/`) to the server via `rsync --delete` without touching `/var/www/exhibit` or `/opt/xnlemon-status`.

## Backend

`server/` is the standard-library Go replacement for the personal Python API (Go 1.22+). Run `cd server && go test ./... && go build -o xnlemon-status .`.

It listens on `127.0.0.1:${PORT:-8095}`. Set `STATUS_TOKEN`, `OWNER_PASSWORD_HASH` (`pbkdf2_sha256:<iterations>:<salt_hex>:<hash_hex>`), and optionally `STATE_FILE` (default `/opt/xnlemon-status/state.json`). Its directory contains the existing `state.json`, `fragments.json`, `sparks.json`, `sessions.json`, and `auth_attempts.json`; copy these unchanged when migrating. Writes flush within about one second and on SIGTERM/SIGINT. Keep `.env` outside Git with mode 600.

For initial installation, place the binary and `.env` in `/opt/xnlemon-status`, install `server/xnlemon-status.service` under `/etc/systemd/system/`, then run `systemctl daemon-reload && systemctl enable --now xnlemon-status`. Stop the Python service before starting Go. The backend deployment workflow uses the existing SSH secrets; its deploy user needs write access to that directory and permission to restart the service. Pushes to `main` changing `server/**` test, build, replace the binary, restart, and check `/api/status`. Backend-only changes skip static deployment.
