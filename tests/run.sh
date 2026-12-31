#!/usr/bin/env bash
# Runs tests/index.html in headless Chrome with a throwaway profile. Exits non-zero on failure.
set -euo pipefail
cd "$(dirname "$0")/.."

chrome="${CHROME:-}"
for c in google-chrome chromium chromium-browser; do
  [ -n "$chrome" ] || chrome="$(command -v "$c" || true)"
done
[ -n "$chrome" ] || { echo "Chrome or Chromium not found (set CHROME=/path/to/chrome)" >&2; exit 2; }

tmp="$(mktemp -d)"
server=""
trap '[ -z "$server" ] || kill "$server" 2>/dev/null || true; rm -rf "$tmp"' EXIT

# Port 0 lets the system pick a free port.
python3 -u -c '
import functools, http.server
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
print(s.server_port, flush=True)
s.serve_forever()' > "$tmp/port" &
server=$!
for _ in $(seq 50); do [ -s "$tmp/port" ] && break; sleep 0.1; done

timeout 90 "$chrome" --headless=new --disable-gpu --no-first-run --user-data-dir="$tmp/profile" \
  --window-size=420,900 --virtual-time-budget=60000 --dump-dom \
  "http://127.0.0.1:$(cat "$tmp/port")/tests/index.html" > "$tmp/out.html" 2> "$tmp/err.txt" || true

python3 - "$tmp/out.html" "$tmp/err.txt" <<'PY'
import html, re, sys
m = re.search(r'<pre id="log" data-status="(\w+)">(.*?)</pre>', open(sys.argv[1]).read(), re.S)
if not m:
    sys.exit("Test page did not load:\n" + open(sys.argv[2]).read()[-2000:])
print(html.unescape(m[2]).strip())
if m[1] != "passed":
    sys.exit(f"Result: {m[1]}")
PY
