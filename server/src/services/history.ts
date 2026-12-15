import { db, withTransaction } from "../db/index.js";
import type { HistoryItem, Track } from "../../../shared/types.js";
import { mapTrack, type TrackRow } from "./library.js";
import { notFound } from "../lib/errors.js";

export function recordPlay(input: {
  trackId: string;
  msPlayed: number;
  context?: string | null;
}): void {
  const track = db.prepare("SELECT id FROM tracks WHERE id = ?").get(input.trackId);
  if (!track) throw notFound("Track tidak ditemukan.", "TRACK_NOT_FOUND");
  const now = Date.now();
  withTransaction(() => {
    db.prepare("INSERT INTO plays (track_id, played_at, ms_played, context) VALUES (?, ?, ?, ?)").run(
      input.trackId,
      now,
      Math.max(0, Math.round(input.msPlayed)),
      input.context ?? null,
    );
    db.prepare("UPDATE tracks SET play_count = play_count + 1, last_played_at = ? WHERE id = ?").run(
      now,
      input.trackId,
    );
  });
}

interface HistoryRow {
  id: number;
  track_id: string;
  played_at: number;
  ms_played: number;
  context: string | null;
  track: TrackRow | null;
}

export function listHistory(limit = 50): HistoryItem[] {
  const rows = db
    .prepare(
      `SELECT p.id, p.track_id, p.played_at, p.ms_played, p.context,
              t.*
         FROM plays p
         LEFT JOIN tracks t ON t.id = p.track_id
        ORDER BY p.played_at DESC
        LIMIT ?`,
    )
    .all(Math.min(200, Math.max(1, limit))) as unknown as Array<HistoryRow & Partial<TrackRow>>;

  return rows.map((row) => ({
    id: Number(row.id),
    trackId: row.track_id,
    playedAt: Number(row.played_at),
    msPlayed: Number(row.ms_played),
    context: row.context,
    track: row.title ? (mapTrack(row as unknown as TrackRow) as Track) : null,
  }));
}

export function recentlyPlayed(limit = 8): Track[] {
  const rows = db
    .prepare(
      `SELECT t.*, MAX(p.played_at) AS last_played
         FROM plays p JOIN tracks t ON t.id = p.track_id
        GROUP BY t.id
        ORDER BY last_played DESC
        LIMIT ?`,
    )
    .all(Math.min(50, Math.max(1, limit))) as unknown as TrackRow[];
  return rows.map(mapTrack);
}
