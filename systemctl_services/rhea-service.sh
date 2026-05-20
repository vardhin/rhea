#!/usr/bin/env bash
set -euo pipefail

searx_pid=
llama_pid=

cleanup() {
  if [ -n "${searx_pid}" ] || [ -n "${llama_pid}" ]; then
    kill ${searx_pid:+"$searx_pid"} ${llama_pid:+"$llama_pid"} 2>/dev/null || true
    wait ${searx_pid:+"$searx_pid"} ${llama_pid:+"$llama_pid"} 2>/dev/null || true
  fi
}

trap cleanup EXIT INT TERM

runuser -u searxng -- /usr/bin/env \
  LANG=C.UTF-8 \
  LANGUAGE=C.UTF-8 \
  LC_ALL=C.UTF-8 \
  SEARX_SETTINGS_PATH=/etc/searxng/settings.yml \
  /usr/bin/bash -c 'cd /var/lib/searxng && exec /usr/bin/searxng-run' &
searx_pid=$!

runuser -u vardhin -- /usr/bin/bash -c \
  'cd /home/vardhin/llama.cpp && exec /home/vardhin/llama.cpp/build/bin/llama-server -fa on -ctk q4_0 -ctv q4_0 -t 8 -c 8156 --chat-template-kwargs '"'"'{"enable_thinking":false}'"'"'' &
llama_pid=$!

runuser -u vardhin -- /usr/bin/env \
  XDG_RUNTIME_DIR=/run/user/1000 \
  WAYLAND_DISPLAY=wayland-0 \
  DISPLAY=:0 \
  /usr/bin/bash -c 'cd /home/vardhin/rhea && exec /usr/bin/uv run main.py'
