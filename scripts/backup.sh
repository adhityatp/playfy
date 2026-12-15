#!/usr/bin/env bash
# Playfy SQLite backup — consistent snapshot via `VACUUM INTO` (no downtime).
# Usage: scripts/backup.sh   |   cron: 0 3 * * * /root/playfy/scripts/backup.sh >> /root/playfy/logs/backup.log 2>&1
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="${DB:-$ROOT/data/playfy.db}"
DEST="${DEST:-$ROOT/data/backup}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"
TARGET="$DEST/playfy-$STAMP.db"

mkdir -p "$DEST"

if [ ! -f "$DB" ]; then
  echo "DB tidak ditemukan: $DB" >&2
  exit 1
fi

# node:sqlite ships with Node 22.5+, so no sqlite3 CLI is needed.
node --input-type=module - "$DB" "$TARGET" <<'NODE'
import { DatabaseSync } from "node:sqlite";
const [src, dest] = process.argv.slice(2);
const db = new DatabaseSync(src);
db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
db.close();
NODE

SIZE="$(stat -c%s "$TARGET")"
{
  echo "created_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "source=$DB"
  echo "file=$(basename "$TARGET")"
  echo "size_bytes=$SIZE"
  echo "node=$(node --version)"
} > "$TARGET.manifest"

echo "Backup OK: $TARGET ($SIZE bytes)"
find "$DEST" -maxdepth 1 -name 'playfy-*.db' -mtime "+$KEEP_DAYS" -print -delete
find "$DEST" -maxdepth 1 -name 'playfy-*.db.manifest' -mtime "+$KEEP_DAYS" -print -delete
