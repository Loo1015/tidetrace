#!/bin/bash
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
PID_FILE="/tmp/lifeline-v020-server.pid"
LOG_FILE="/tmp/lifeline-v020-server.log"

find_python() {
  for cand in \
    /opt/homebrew/bin/python3 \
    /usr/local/bin/python3 \
    /Library/Frameworks/Python.framework/Versions/Current/bin/python3 \
    "$(command -v python3 2>/dev/null || true)"; do
    if [ -n "$cand" ] && [ -x "$cand" ]; then
      if "$cand" -c "import http.server" >/dev/null 2>&1; then
        echo "$cand"
        return 0
      fi
    fi
  done
  return 1
}

open_url() {
  local url="$1"
  if [ -d "/Applications/Google Chrome.app" ]; then
    open -a "Google Chrome" "$url"
  elif [ -d "/Applications/Microsoft Edge.app" ]; then
    open -a "Microsoft Edge" "$url"
  else
    open "$url"
  fi
}

PY="$(find_python || true)"
if [ -z "$PY" ]; then
  echo "未检测到可用的 Python 3，无法启动汐迹（Tidetrace）本地服务。"
  echo "请在终端运行 xcode-select --install 或从 https://www.python.org/downloads/ 安装 Python 3 后重试。"
  echo ""
  read -r -p "按回车键关闭窗口..."
  exit 1
fi

# 1. 如果同目录服务已在后台运行，直接复用原端口打开浏览器
REUSE_OUT="$("$PY" "$DIR/serve.py" --probe-only 2>/dev/null || true)"
if [[ "$REUSE_OUT" == REUSE\ http://* ]]; then
  URL="${REUSE_OUT#REUSE }"
  open_url "$URL"
  osascript -e 'tell application "Terminal" to if (count of windows) > 0 then close front window' >/dev/null 2>&1 &
  exit 0
fi

# 2. 后台静默启动本地服务
rm -f "$LOG_FILE"
nohup "$PY" "$DIR/serve.py" --pid-file "$PID_FILE" >"$LOG_FILE" 2>&1 </dev/null &
SRV_PID=$!

URL=""
for _ in $(seq 1 40); do
  if [ -f "$LOG_FILE" ]; then
    LINE="$(grep -m1 '^READY http://' "$LOG_FILE" 2>/dev/null || true)"
    if [ -n "$LINE" ]; then
      URL="${LINE#READY }"
      break
    fi
  fi
  if ! kill -0 "$SRV_PID" 2>/dev/null; then
    break
  fi
  sleep 0.1
done

if [ -z "$URL" ]; then
  echo "汐迹本地服务启动失败，日志如下："
  [ -f "$LOG_FILE" ] && cat "$LOG_FILE"
  echo ""
  read -r -p "按回车键关闭窗口..."
  exit 1
fi

open_url "$URL"
osascript -e 'tell application "Terminal" to if (count of windows) > 0 then close front window' >/dev/null 2>&1 &
exit 0
