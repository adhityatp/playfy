import fs from "node:fs/promises";
import path from "node:path";
import { dirs, quotaBytes } from "../config.js";
import { db, withTransaction } from "../db/index.js";
import { ApiError } from "../lib/errors.js";
import type { Track } from "../../../shared/types.js";
import type { YouTubeInfo } from "./ytdlp.js";

export interface TrackRow {
  id: string;
  youtube_id: string | null;
  title: string;
  artist: string | null;
  artist_key: string;
  album: string | null;
  year: number | null;
  duration_ms: number;
  bitrate_kbps: number;
  size_bytes: number;
  file_path: string;
  cover_path: string | null;
  peaks_path: string | null;
  source_kind: "youtube" | "upload";
  source_url: string | null;
  favorite: number;
  play_count: number;
  last_played_at: number | null;
  status: "ready" | "missing" | "deleting";
  added_at: number;
  updated_at: number;
}

export function mapTrack(row: TrackRow): Track {
  return {
    id: row.id,
    youtubeId: row.youtube_id,
    title: row.title,
    artist: row.artist,
    artistKey: row.artist_key,
    album: row.album,
    year: row.year,
    durationMs: row.duration_ms,
    bitrateKbps: row.bitrate_kbps,
    sizeBytes: row.size_bytes,
    favorite: row.favorite === 1,
    playCount: row.play_count,
    lastPlayedAt: row.last_played_at,
    addedAt: row.added_at,
    updatedAt: row.updated_at,
    status: row.status,
    hasCover: Boolean(row.cover_path),
    sourceKind: row.source_kind,
    sourceUrl: row.source_url,
  };
}

export function slugifyArtist(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || "unknown";
}

const DASH_SPLIT = /\s+[-–—]\s+/;
const BRACKET_GROUP = /\s*[\(\[]([^\)\]]{0,80})[\)\]]/g;
const NOISE_WORDS = new Set([
  "official",
  "music",
  "video",
  "audio",
  "lyrics",
  "lyric",
  "visualizer",
  "hd",
  "hq",
  "4k",
  "8k",
  "remaster",
  "remastered",
  "mv",
  "m/v",
  "version",
  "edit",
  "explicit",
  "clean",
  "full",
]);

/** Removes only "decoration" groups like (Official Video), [4K Remaster] — keeps (feat. …). */
function stripTitleNoise(raw: string): string {
  const stripped = raw.replace(BRACKET_GROUP, (match, inner: string) => {
    const words = inner
      .toLowerCase()
      .split(/[\s/\-–—]+/)
      .filter(Boolean);
    if (words.length === 0) return "";
    return words.every((word) => NOISE_WORDS.has(word)) ? "" : match;
  });
  return stripped.replace(/\s{2,}/g, " ").replace(/[\s\-–—]+$/, "").trim();
}

function cleanChannel(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/\s*-\s*topic$/i, "")
    .replace(/\s*vevo$/i, "")
    .replace(/\s*official$/i, "")
    .trim();
  return cleaned.length > 0 ? cleaned : raw.trim();
}

export interface DerivedMetadata {
  title: string;
  artist: string;
  artistKey: string;
  year: number | null;
}

export function deriveMetadata(info: YouTubeInfo): DerivedMetadata {
  let title = info.title.trim();
  let artist: string | null = info.artist?.trim() || null;

  if (info.track && info.artist) {
    title = info.track.trim();
  } else if (DASH_SPLIT.test(title)) {
    const parts = title.split(DASH_SPLIT);
    const head = parts[0]?.trim() ?? "";
    if (head.length >= 2 && head.length <= 60) {
      artist = artist ?? head;
      title = parts.slice(1).join(" - ").trim();
    }
  }

  title = stripTitleNoise(title) || info.title.trim();
  artist = artist ?? cleanChannel(info.uploader) ?? cleanChannel(info.channel) ?? "Unknown Artist";

  const year = info.uploadDate && /^\d{8}$/.test(info.uploadDate)
    ? Number(info.uploadDate.slice(0, 4))
    : null;

  return { title, artist, artistKey: slugifyArtist(artist), year };
}

export function findByYoutubeId(videoId: string): TrackRow | undefined {
  return db.prepare("SELECT * FROM tracks WHERE youtube_id = ?").get(videoId) as TrackRow | undefined;
}

export function getTrackRow(id: string): TrackRow | undefined {
  return db.prepare("SELECT * FROM tracks WHERE id = ?").get(id) as TrackRow | undefined;
}

export interface InsertTrackInput {
  id: string;
  youtubeId: string;
  title: string;
  artist: string;
  artistKey: string;
  album: string | null;
  year: number | null;
  durationMs: number;
  bitrateKbps: number;
  sizeBytes: number;
  fileName: string;
  coverFileName: string | null;
  peaksFileName: string | null;
  sourceUrl: string;
}

export function insertTrack(input: InsertTrackInput): TrackRow {
  const now = Date.now();
  withTransaction(() => {
    db.prepare(
      `INSERT INTO tracks (
        id, youtube_id, title, artist, artist_key, album, year,
        duration_ms, bitrate_kbps, size_bytes, file_path, cover_path, peaks_path,
        source_kind, source_url, favorite, play_count, last_played_at, status, added_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'youtube', ?, 0, 0, NULL, 'ready', ?, ?)`,
    ).run(
      input.id,
      input.youtubeId,
      input.title,
      input.artist,
      input.artistKey,
      input.album,
      input.year,
      input.durationMs,
      input.bitrateKbps,
      input.sizeBytes,
      input.fileName,
      input.coverFileName,
      input.peaksFileName,
      input.sourceUrl,
      now,
      now,
    );
  });
  const row = getTrackRow(input.id);
  if (!row) throw new ApiError(500, "Track gagal disimpan.", "TRACK_INSERT_FAILED");
  return row;
}

export interface ListParams {
  q?: string;
  sort?: string;
  order?: string;
  artist?: string;
  status?: string;
  favorite?: boolean;
  limit?: number;
  offset?: number;
}

export function listTracks(params: ListParams): { items: Track[]; total: number } {
  const limit = Math.min(200, Math.max(1, params.limit ?? 50));
  const offset = Math.max(0, params.offset ?? 0);
  const where: string[] = [];
  const args: Array<string | number> = [];

  let join = "";
  if (params.q && params.q.trim().length > 0) {
    const match = params.q
      .trim()
      .split(/\s+/)
      .map((token) => `"${token.replace(/"/g, "")}"*`)
      .join(" AND ");
    join = "JOIN tracks_fts f ON f.rowid = t.rowid";
    where.push("tracks_fts MATCH ?");
    args.push(match);
  }
  if (params.artist) {
    where.push("t.artist_key = ?");
    args.push(params.artist);
  }
  if (params.status) {
    where.push("t.status = ?");
    args.push(params.status);
  }
  if (params.favorite) {
    where.push("t.favorite = 1");
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const sortMap: Record<string, { expr: string; dir: "ASC" | "DESC" }> = {
    added: { expr: "t.added_at", dir: "DESC" },
    title: { expr: "t.title COLLATE NOCASE", dir: "ASC" },
    artist: { expr: "t.artist COLLATE NOCASE", dir: "ASC" },
    album: { expr: "t.album COLLATE NOCASE", dir: "ASC" },
    year: { expr: "t.year", dir: "DESC" },
    duration: { expr: "t.duration_ms", dir: "DESC" },
    size: { expr: "t.size_bytes", dir: "DESC" },
    plays: { expr: "t.play_count", dir: "DESC" },
    played: { expr: "COALESCE(t.last_played_at, 0)", dir: "DESC" },
    status: { expr: "t.status", dir: "ASC" },
  };
  const chosen = sortMap[params.sort ?? "added"] ?? sortMap.added;
  const dir = params.order === "asc" ? "ASC" : params.order === "desc" ? "DESC" : chosen.dir;
  const orderSql = `${chosen.expr} ${dir}, t.title COLLATE NOCASE ASC`;

  const rows = db
    .prepare(`SELECT t.* FROM tracks t ${join} ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`)
    .all(...args, limit, offset) as unknown as TrackRow[];

  const countRow = db
    .prepare(`SELECT COUNT(*) AS c FROM tracks t ${join} ${whereSql}`)
    .get(...args) as { c: number };

  return { items: rows.map(mapTrack), total: Number(countRow?.c ?? 0) };
}

export function updateTrackMetadata(
  id: string,
  patch: { title?: string; artist?: string; album?: string | null; year?: number | null },
): TrackRow {
  const row = getTrackRow(id);
  if (!row) throw new ApiError(404, "Track tidak ditemukan.", "TRACK_NOT_FOUND");

  const title = patch.title?.trim() || row.title;
  const artist = patch.artist?.trim() || row.artist || "Unknown Artist";
  const artistKey = patch.artist ? slugifyArtist(artist) : row.artist_key;
  const album = patch.album === undefined ? row.album : patch.album;
  const year = patch.year === undefined ? row.year : patch.year;

  db.prepare(
    "UPDATE tracks SET title = ?, artist = ?, artist_key = ?, album = ?, year = ?, updated_at = ? WHERE id = ?",
  ).run(title, artist, artistKey, album, year, Date.now(), id);

  const updated = getTrackRow(id);
  if (!updated) throw new ApiError(500, "Track gagal diupdate.", "TRACK_UPDATE_FAILED");
  return updated;
}

async function removeIfExists(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath);
  } catch {
    // already gone
  }
}

export async function deleteTrack(id: string): Promise<void> {
  const row = getTrackRow(id);
  if (!row) throw new ApiError(404, "Track tidak ditemukan.", "TRACK_NOT_FOUND");

  db.prepare("UPDATE tracks SET status = 'deleting', updated_at = ? WHERE id = ?").run(Date.now(), id);
  await removeIfExists(path.join(dirs.audio, row.file_path));
  if (row.cover_path) await removeIfExists(path.join(dirs.covers, row.cover_path));
  if (row.peaks_path) await removeIfExists(path.join(dirs.peaks, row.peaks_path));
  db.prepare("DELETE FROM tracks WHERE id = ?").run(id);
}

export async function usedBytes(): Promise<number> {
  let total = 0;
  for (const dir of [dirs.audio, dirs.covers, dirs.peaks]) {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        try {
          const stat = await fs.stat(path.join(dir, entry.name));
          total += stat.size;
        } catch {
          // raced with delete
        }
      }
    } catch {
      // dir not created yet
    }
  }
  return total;
}

export async function assertQuota(extraBytes: number): Promise<void> {
  const used = await usedBytes();
  if (used + extraBytes > quotaBytes) {
    const freeMb = Math.max(0, Math.floor((quotaBytes - used) / 1024 / 1024));
    throw new ApiError(
      409,
      `Kuota penyimpanan penuh (sisa ${freeMb} MB dari ${Math.floor(quotaBytes / 1024 ** 3)} GB). Hapus beberapa lagu dulu.`,
      "QUOTA_EXCEEDED",
    );
  }
}

/** Marks DB rows whose MP3 vanished from disk (cheap boot-time safety net). */
export async function reconcileMissing(): Promise<number> {
  const rows = db.prepare("SELECT id, file_path FROM tracks WHERE status = 'ready'").all() as Array<{
    id: string;
    file_path: string;
  }>;
  let missing = 0;
  let existing: Set<string>;
  try {
    existing = new Set(await fs.readdir(dirs.audio));
  } catch {
    existing = new Set();
  }
  for (const row of rows) {
    if (existing.has(row.file_path)) continue;
    db.prepare("UPDATE tracks SET status = 'missing', updated_at = ? WHERE id = ?").run(Date.now(), row.id);
    missing += 1;
  }
  return missing;
}
