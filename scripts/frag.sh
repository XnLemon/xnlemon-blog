#!/usr/bin/env bash
# Publish, list, or delete XnLemon's cloud fragments from terminal (uses Bearer token from ~/.config/xnlemon-status/env)
# Usage:
#   ./scripts/frag.sh "凌晨三点半，终于有了自己的小站" [标签]
#   ./scripts/frag.sh --list
#   ./scripts/frag.sh --del <fragment_id>
set -euo pipefail

ENV_FILE="$HOME/.config/xnlemon-status/env"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing $ENV_FILE" >&2
  exit 1
fi

# shellcheck disable=SC1090
source "$ENV_FILE"
API_BASE="${XNLEMON_STATUS_URL%/status}"

if [[ "${1:-}" == "--list" || "${1:-}" == "-l" || -z "${1:-}" ]]; then
  curl -fsSL "$API_BASE/fragments" | python3 -m json.tool
elif [[ "${1:-}" == "--del" || "${1:-}" == "-d" ]]; then
  ID="${2:?Provide fragment id}"
  curl -fsSL -X DELETE "$API_BASE/fragments/$ID" -H "Authorization: Bearer $XNLEMON_STATUS_TOKEN"
  echo ""
else
  TEXT="$1"
  TAG="${2:-此刻}"
  PAYLOAD=$(python3 -c 'import json,sys; print(json.dumps({"text":sys.argv[1],"tag":sys.argv[2]}, ensure_ascii=False))' "$TEXT" "$TAG")
  curl -fsSL -X POST "$API_BASE/fragments" \
    -H "Authorization: Bearer $XNLEMON_STATUS_TOKEN" \
    -H "Content-Type: application/json" \
    -d "$PAYLOAD"
  echo ""
fi
