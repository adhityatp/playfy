#!/usr/bin/env bash
# Downloads a standalone yt-dlp binary into ./bin/yt-dlp (new machine / reinstall).
# On this server the binary was copied from the ytconvert container instead:
#   docker cp ytconvert:/usr/local/bin/yt-dlp ./bin/yt-dlp && chmod +x ./bin/yt-dlp
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p bin
URL="https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux"
echo "Mengunduh yt-dlp dari $URL"
curl -fL --retry 3 --connect-timeout 15 "$URL" -o bin/yt-dlp
chmod +x bin/yt-dlp
./bin/yt-dlp --version
echo "OK: ./bin/yt-dlp siap"
