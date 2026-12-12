#!/usr/bin/env bash
# Quick CLI helper to set or clear custom live status on your blog
# Usage:
#   ./scripts/me-status.sh "出门喝咖啡了 ☕" 60
#   ./scripts/me-status.sh --clear
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${1:-}" == "--clear" || "${1:-}" == "-c" ]]; then
  /usr/bin/python3 "$SCRIPT_DIR/mac-status-reporter.py" --clear
elif [[ -n "${1:-}" ]]; then
  MINS="${2:-60}"
  /usr/bin/python3 "$SCRIPT_DIR/mac-status-reporter.py" --manual "$1" --minutes "$MINS"
else
  /usr/bin/python3 "$SCRIPT_DIR/mac-status-reporter.py"
fi
