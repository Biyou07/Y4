#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${PORT:-8000}"
DATA_DIR="${DATA_DIR:-$DIR/../arcade_vault}"

cleanup() {
  if [[ -n "${SERVER_PID:-}" ]]; then kill "$SERVER_PID" 2>/dev/null || true; fi
  if [[ -n "${CF_PID:-}" ]]; then kill "$CF_PID" 2>/dev/null || true; fi
}
trap cleanup EXIT INT TERM

python3 "$DIR/server.py" --host 0.0.0.0 --port "$PORT" --data-dir "$DATA_DIR" &
SERVER_PID=$!

sleep 1
echo ""
echo "Starting Cloudflare Quick Tunnel (Ctrl+C to stop both server & tunnel)..."
cloudflared tunnel --url "http://127.0.0.1:$PORT" --no-autoupdate &
CF_PID=$!
wait "$CF_PID"
