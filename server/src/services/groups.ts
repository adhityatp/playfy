import { db, withTransaction } from "../db/index.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import { randomId } from "../lib/ids.js";
import type { Group, Track } from "../../../shared/types.js";
import { getTrackRow, mapTrack, type TrackRow } from "./library.js";

interface GroupRow {
  id: string;
  name: string;
  description: string | null;
  cover_track_id: string | null;
  created_at: number;
  updated_at: number;
  trackCount?: number;
  fallbackCoverId?: string | null;
}

function mapGroup(row: GroupRow): Group {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    trackCount: Number(row.trackCount ?? 0),
    coverTrackId: row.cover_track_id ?? row.fallbackCoverId ?? null,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export function listGroups(): Group[] {
  const rows = db
    .prepare(
      `SELECT g.*,
         (SELECT COUNT(*) FROM group_tracks gt WHERE gt.group_id = g.id) AS trackCount,
         (SELECT gt.track_id FROM group_tracks gt WHERE gt.group_id = g.id
            ORDER BY gt.position LIMIT 1) AS fallbackCoverId
       FROM groups g
       ORDER BY g.updated_at DESC`,
    )
    .all() as unknown as GroupRow[];
  return rows.map(mapGroup);
}

export function getGroupRow(id: string): GroupRow | undefined {
  return db.prepare("SELECT * FROM groups WHERE id = ?").get(id) as GroupRow | undefined;
}

export function getGroup(id: string): Group | null {
  const row = getGroupRow(id);
  if (!row) return null;
  const tracks = groupTracks(id);
  return { ...mapGroup({ ...row, trackCount: tracks.length }), trackCount: tracks.length };
}

export function groupTracks(id: string): Track[] {
  const rows = db
    .prepare(
      `SELECT t.* FROM group_tracks gt
         JOIN tracks t ON t.id = gt.track_id
        WHERE gt.group_id = ?
        ORDER BY gt.position ASC`,
    )
    .all(id) as unknown as TrackRow[];
  return rows.map(mapTrack);
}

function cleanName(raw: string): string {
  const name = raw.trim();
  if (name.length === 0) throw badRequest("Nama grup tidak boleh kosong.", "INVALID_GROUP_NAME");
  if (name.length > 80) throw badRequest("Nama grup maksimal 80 karakter.", "INVALID_GROUP_NAME");
  return name;
}

export function createGroup(input: { name: string; description?: string | null }): Group {
  const name = cleanName(input.name);
  const now = Date.now();
  const existing = db.prepare("SELECT id FROM groups WHERE lower(name) = lower(?)").get(name);
  if (existing) throw conflict("Grup dengan nama itu sudah ada.", "GROUP_EXISTS");
  const id = randomId(12);
  db.prepare(
    "INSERT INTO groups (id, name, description, cover_track_id, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?)",
  ).run(id, name, input.description?.trim() || null, now, now);
  const row = getGroupRow(id);
  if (!row) throw new Error("group insert failed");
  return mapGroup({ ...row, trackCount: 0 });
}

export function updateGroup(
  id: string,
  patch: { name?: string; description?: string | null; coverTrackId?: string | null },
): Group {
  const row = getGroupRow(id);
  if (!row) throw notFound("Grup tidak ditemukan.", "GROUP_NOT_FOUND");

  const name = patch.name === undefined ? row.name : cleanName(patch.name);
  if (patch.name !== undefined && name.toLowerCase() !== row.name.toLowerCase()) {
    const clash = db
      .prepare("SELECT id FROM groups WHERE lower(name) = lower(?) AND id != ?")
      .get(name, id);
    if (clash) throw conflict("Grup dengan nama itu sudah ada.", "GROUP_EXISTS");
  }
  const description = patch.description === undefined ? row.description : patch.description?.trim() || null;
  const coverTrackId =
    patch.coverTrackId === undefined ? row.cover_track_id : patch.coverTrackId;

  db.prepare("UPDATE groups SET name = ?, description = ?, cover_track_id = ?, updated_at = ? WHERE id = ?").run(
    name,
    description,
    coverTrackId,
    Date.now(),
    id,
  );
  const updated = getGroupRow(id);
  if (!updated) throw new Error("group update failed");
  return mapGroup(updated);
}

export function deleteGroup(id: string): void {
  const result = db.prepare("DELETE FROM groups WHERE id = ?").run(id);
  if (Number(result.changes ?? 0) === 0) throw notFound("Grup tidak ditemukan.", "GROUP_NOT_FOUND");
}

export function addTracksToGroup(
  id: string,
  trackIds: string[],
): { added: number; skipped: number } {
  const row = getGroupRow(id);
  if (!row) throw notFound("Grup tidak ditemukan.", "GROUP_NOT_FOUND");
  if (!Array.isArray(trackIds) || trackIds.length === 0) {
    throw badRequest("trackIds wajib berisi minimal satu ID.", "INVALID_TRACK_IDS");
  }
  const raw = trackIds.filter((value): value is string => typeof value === "string");
  const unique = [...new Set(raw)];
  const maxRow = db
    .prepare("SELECT COALESCE(MAX(position), -1) AS pos FROM group_tracks WHERE group_id = ?")
    .get(id) as { pos: number };
  let position = Number(maxRow?.pos ?? -1) + 1;
  const now = Date.now();
  let added = 0;

  withTransaction(() => {
    for (const trackId of unique) {
      if (!getTrackRow(trackId)) continue;
      const result = db
        .prepare(
          "INSERT OR IGNORE INTO group_tracks (group_id, track_id, position, added_at) VALUES (?, ?, ?, ?)",
        )
        .run(id, trackId, position, now);
      if (Number(result.changes ?? 0) > 0) {
        added += 1;
        position += 1;
      }
    }
    db.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(now, id);
  });

  return { added, skipped: raw.length - added };
}

export function removeTrackFromGroup(id: string, trackId: string): void {
  const result = db
    .prepare("DELETE FROM group_tracks WHERE group_id = ? AND track_id = ?")
    .run(id, trackId);
  if (Number(result.changes ?? 0) === 0) throw notFound("Track tidak ada di grup ini.", "NOT_IN_GROUP");
  normalizePositions(id);
  db.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(Date.now(), id);
}

function normalizePositions(id: string): void {
  const rows = db
    .prepare("SELECT track_id FROM group_tracks WHERE group_id = ? ORDER BY position ASC, added_at ASC")
    .all(id) as Array<{ track_id: string }>;
  withTransaction(() => {
    rows.forEach((row, index) => {
      db.prepare("UPDATE group_tracks SET position = ? WHERE group_id = ? AND track_id = ?").run(
        index,
        id,
        row.track_id,
      );
    });
  });
}

/** Rewrites every position 0..n-1 in one transaction; unknown ids are ignored. */
export function reorderGroup(id: string, trackIds: string[]): void {
  if (!getGroupRow(id)) throw notFound("Grup tidak ditemukan.", "GROUP_NOT_FOUND");
  if (!Array.isArray(trackIds) || trackIds.length === 0) {
    throw badRequest("trackIds wajib berisi urutan lagu.", "INVALID_TRACK_IDS");
  }
  const current = db
    .prepare("SELECT track_id FROM group_tracks WHERE group_id = ? ORDER BY position ASC")
    .all(id) as Array<{ track_id: string }>;
  const currentIds = current.map((row) => row.track_id);
  const wanted = trackIds.filter((value) => currentIds.includes(value));
  for (const trackId of currentIds) {
    if (!wanted.includes(trackId)) wanted.push(trackId);
  }
  const now = Date.now();
  withTransaction(() => {
    wanted.forEach((trackId, index) => {
      db.prepare("UPDATE group_tracks SET position = ? WHERE group_id = ? AND track_id = ?").run(
        index,
        id,
        trackId,
      );
    });
    db.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(now, id);
  });
}
