#!/usr/bin/env bash
set -euo pipefail

if ! command -v tmux >/dev/null 2>&1; then
  echo "tmux is required but not installed." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
SESSION_NAME="${TMUX_SESSION_NAME:-ai-agent-boilerplate}"

ENV_BACKEND_PORT=""
if [ -f "$ROOT_DIR/.env" ]; then
  ENV_BACKEND_PORT="$(
    grep -E '^BACKEND_PORT=' "$ROOT_DIR/.env" \
      | tail -n 1 \
      | cut -d '=' -f 2- \
      | tr -d '[:space:]'
  )"
fi
RESOLVED_BACKEND_PORT="${BACKEND_PORT:-${ENV_BACKEND_PORT:-3000}}"
BACKEND_HEALTH_URL="${TMUX_BACKEND_HEALTH_URL:-http://localhost:${RESOLVED_BACKEND_PORT}/api/health}"

if tmux has-session -t "$SESSION_NAME" 2>/dev/null; then
  echo "tmux session '$SESSION_NAME' already exists. Attaching..."
  exec tmux attach-session -t "$SESSION_NAME"
fi

tmux new-session -d -s "$SESSION_NAME" -c "$ROOT_DIR" "exec npm run start:prod:backend"
tmux set-option -t "$SESSION_NAME" remain-on-exit off

tmux split-window -h -t "$SESSION_NAME:0.0" -c "$ROOT_DIR" \
  "exec env BACKEND_HEALTH_URL=\"$BACKEND_HEALTH_URL\" START_LABEL=\"bot\" START_COMMAND=\"npm run start:prod:bot\" bash \"$ROOT_DIR/tools/wait-backend-and-start-bot.sh\""

tmux split-window -v -t "$SESSION_NAME:0.1" -c "$ROOT_DIR" \
  "exec env BACKEND_HEALTH_URL=\"$BACKEND_HEALTH_URL\" START_LABEL=\"admin\" START_COMMAND=\"npm run start:admin\" bash \"$ROOT_DIR/tools/wait-backend-and-start-bot.sh\""

tmux select-layout -t "$SESSION_NAME:0" tiled
tmux select-pane -t "$SESSION_NAME:0.0"

echo "tmux session '$SESSION_NAME' created."
exec tmux attach-session -t "$SESSION_NAME"
