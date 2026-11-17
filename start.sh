#!/bin/sh
# Start de tijdlijn lokaal en open hem in de browser.
cd "$(dirname "$0")" || exit 1
PORT="${1:-8765}"
(sleep 1 && open "http://localhost:$PORT") &
exec python3 -m http.server "$PORT"
