#!/bin/bash
cd "$(dirname "$0")"

PORT=3847

# Stop any old instance on this port
OLD=$(lsof -ti:"$PORT" 2>/dev/null)
if [ -n "$OLD" ]; then
  echo "Stopping previous server (PID $OLD)…"
  kill -9 $OLD 2>/dev/null
  sleep 1
fi

if [ ! -d node_modules ]; then
  echo "Installing dependencies…"
  npm install || { echo "npm install failed"; read -p "Press Enter to close…"; exit 1; }
fi

echo ""
echo "  Starting DaisyDisk Analyzer Pro…"
echo "  Open: http://127.0.0.1:$PORT"
echo ""

exec node server.js
