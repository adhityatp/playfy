#!/usr/bin/env bash
# Installs ./bin/yt-dlp (not committed: ~40 MB).
# 1) Try the official standalone binary from GitHub releases
# 2) Fallback on this server: copy the proven binary out of the `ytconvert` container
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p bin

if [ ! -x bin/yt-dlp ]; then
  URL="https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux"
  echo "Mengunduh yt-dlp dari $URL"
  if ! curl -fL --retry 2 --connect-timeout 15 "$URL" -o bin/yt-dlp; then
    echo "Unduhan gagal — mencoba salin dari container ytconvert…"
    rm -f bin/yt-dlp
    docker cp ytconvert:/usr/local/bin/yt-dlp ./bin/yt-dlp
  fi
  chmod +x bin/yt-dlp
fi

./bin/yt-dlp --version
echo "OK: ./bin/yt-dlp siap"
