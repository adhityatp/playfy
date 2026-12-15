import { db, withTransaction } from "../db/index.js";
import { ApiError, badRequest, conflict, notFound } from "../lib/errors.js";
import type { Artist, Track } from "../../../shared/types.js";
import { listTracks, slugifyArtist } from "./library.js";

interface ArtistRow {
  key: string;
  name: string | null;
  trackCount: number;
  totalDurationMs: number;
  coverTrackId: string | null;
  lastAddedAt: number;
}

function mapArtist(row: ArtistRow): Artist {
  return {
    key: row.key,
    name: row.name ?? row.key,
    trackCount: Number(row.trackCount ?? 0),
    totalDurationMs: Number(row.totalDurationMs ?? 0),
    coverTrackId: row.coverTrackId ?? null,
    lastAddedAt: Number(row.lastAddedAt ?? 0),
  };
}

const SORT_SQL: Record<string, string> = {
  name: "name COLLATE NOCASE ASC",
  tracks: "trackCount DESC, name COLLATE NOCASE ASC",
  recent: "lastAddedAt DESC",
};

/**
 * Artists are not a table: they are aggregated from tracks.artist_key.
 * `name` follows the newest track of that artist so a rename surfaces immediately.
 */
export function listArtists(params: { sort?: string; limit?: number } = {}): Artist[] {
  const limit = Math.min(500, Math.max(1, params.limit ?? 200));
  const order = SORT_SQL[params.sort ?? "name"] ?? SORT_SQL.name;
  const rows = db
    .prepare(
      `SELECT
         t.artist_key AS key,
         (SELECT t2.artist FROM tracks t2
            WHERE t2.artist_key = t.artist_key
            ORDER BY t2.added_at DESC LIMIT 1) AS name,
         COUNT(*) AS trackCount,
         COALESCE(SUM(t.duration_ms), 0) AS totalDurationMs,
         (SELECT t3.id FROM tracks t3
            WHERE t3.artist_key = t.artist_key AND t3.cover_path IS NOT NULL
            ORDER BY t3.added_at DESC LIMIT 1) AS coverTrackId,
         MAX(t.added_at) AS lastAddedAt
       FROM tracks t
       GROUP BY t.artist_key
       ORDER BY ${order}
       LIMIT ?`,
    )
    .all(limit) as unknown as ArtistRow[];
  return rows.map(mapArtist);
}

export function getArtist(key: string): Artist | null {
  const row = db
    .prepare(
      `SELECT
         t.artist_key AS key,
         (SELECT t2.artist FROM tracks t2
            WHERE t2.artist_key = t.artist_key
            ORDER BY t2.added_at DESC LIMIT 1) AS name,
         COUNT(*) AS trackCount,
         COALESCE(SUM(t.duration_ms), 0) AS totalDurationMs,
         (SELECT t3.id FROM tracks t3
            WHERE t3.artist_key = t.artist_key AND t3.cover_path IS NOT NULL
            ORDER BY t3.added_at DESC LIMIT 1) AS coverTrackId,
         MAX(t.added_at) AS lastAddedAt
       FROM tracks t
       WHERE t.artist_key = ?
       GROUP BY t.artist_key`,
    )
    .get(key) as unknown as ArtistRow | undefined;
  return row ? mapArtist(row) : null;
}

export function artistTracks(
  key: string,
  params: { sort?: string; limit?: number; offset?: number } = {},
): { items: Track[]; total: number } {
  if (!getArtist(key)) throw notFound("Artis tidak ditemukan.", "ARTIST_NOT_FOUND");
  return listTracks({
    artist: key,
    sort: params.sort ?? "added",
    limit: params.limit ?? 50,
    offset: params.offset ?? 0,
  });
}

export function renameArtist(key: string, rawName: string): { updatedTracks: number; artistKey: string } {
  const name = rawName.trim();
  if (name.length === 0) throw badRequest("Nama artis tidak boleh kosong.", "INVALID_ARTIST_NAME");
  if (name.length > 120) throw badRequest("Nama artis maksimal 120 karakter.", "INVALID_ARTIST_NAME");

  const source = getArtist(key);
  if (!source) throw notFound("Artis tidak ditemukan.", "ARTIST_NOT_FOUND");

  const nextKey = slugifyArtist(name);
  if (nextKey !== key && getArtist(nextKey)) {
    throw conflict(
      `Artis "${nextKey}" sudah ada. Gunakan merge untuk menggabungkan.`,
      "ARTIST_EXISTS",
    );
  }

  const now = Date.now();
  const result = withTransaction(() =>
    db
      .prepare("UPDATE tracks SET artist = ?, artist_key = ?, updated_at = ? WHERE artist_key = ?")
      .run(name, nextKey, now, key),
  );
  return { updatedTracks: Number(result.changes ?? 0), artistKey: nextKey };
}

export function mergeArtist(key: string, intoKey: string): { updatedTracks: number; artistKey: string } {
  if (key === intoKey) throw badRequest("Tidak bisa merge artis ke dirinya sendiri.", "INVALID_MERGE");
  const source = getArtist(key);
  if (!source) throw notFound("Artis sumber tidak ditemukan.", "ARTIST_NOT_FOUND");
  const target = getArtist(intoKey);
  if (!target) throw notFound("Artis tujuan tidak ditemukan.", "ARTIST_NOT_FOUND");

  const now = Date.now();
  const result = withTransaction(() =>
    db
      .prepare("UPDATE tracks SET artist = ?, artist_key = ?, updated_at = ? WHERE artist_key = ?")
      .run(target.name, intoKey, now, key),
  );
  return { updatedTracks: Number(result.changes ?? 0), artistKey: intoKey };
}

export function requireArtist(key: string): Artist {
  const artist = getArtist(key);
  if (!artist) throw new ApiError(404, "Artis tidak ditemukan.", "ARTIST_NOT_FOUND");
  return artist;
}
