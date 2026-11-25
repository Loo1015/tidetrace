#!/bin/bash
set -euo pipefail

PID_FILE="/tmp/lifeline-v020-server.pid"

if [ -f "$PID_FILE" ]; then
  PID="$(head -n 1 "$PID_FILE" | tr -d '[:space:]')"
  if [[ "$PID" =~ ^[0-9]+$ ]] && kill -0 "$PID" 2>/dev/null; then
    CMD="$(ps -p "$PID" -o command= 2>/dev/null || true)"
    if [[ "$CMD" == *"serve.py"* ]]; then
      kill "$PID" 2>/dev/null || true
    fi
  fi
  rm -f "$PID_FILE"
fi

echo "汐迹后台服务已关闭。"
sleep 0.8
osascript -e 'tell application "Terminal" to if (count of windows) > 0 then close front window' >/dev/null 2>&1 &
exit 0
