#!/bin/sh
set -eu
app_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ "$(uname -s)" = Darwin ]; then
  open -a "Google Chrome" "$app_dir/index.html" || open "$app_dir/index.html"
else
  for browser in google-chrome google-chrome-stable chromium chromium-browser; do
    if command -v "$browser" >/dev/null 2>&1; then
      exec "$browser" "$app_dir/index.html"
    fi
  done
  exec xdg-open "$app_dir/index.html"
fi
