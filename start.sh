#!/bin/bash
cd "$(dirname "$0")"

PORT=3847

# Stop any old instance on this port
# (only if the listener is a node process, so unrelated apps are never killed)
for OLD in $(lsof -ti:"$PORT" -sTCP:LISTEN 2>/dev/null); do
  if [ "$(ps -p "$OLD" -o comm= 2>/dev/null | xargs basename 2>/dev/null)" = "node" ]; then
    echo "Stopping previous server (PID $OLD)…"
    kill "$OLD" 2>/dev/null
    sleep 1
  else
    echo "Port $PORT is used by another program (PID $OLD); BloomDisk will pick the next free port."
  fi
done

if [ ! -d node_modules ]; then
  echo "Installing dependencies…"
  npm install || { echo "npm install failed"; read -p "Press Enter to close…"; exit 1; }
fi

echo ""
echo "  Starting BloomDisk…"
echo "  Open: http://127.0.0.1:$PORT"
echo ""

exec node server.js
