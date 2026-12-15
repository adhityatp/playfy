import { Router } from "express";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { dirs } from "../config.js";
import { db } from "../db/index.js";
import { ApiError, badRequest, notFound } from "../lib/errors.js";
import { idSchema } from "../lib/validate.js";
import { readGate, requireAdmin } from "../middleware/auth.js";
import {
  deleteTrack,
  getTrackRow,
  listTracks,
  mapTrack,
  updateTrackMetadata,
} from "../services/library.js";

export const tracksRouter: Router = Router();

function requireId(raw: string | undefined): string {
  const parsed = idSchema.safeParse(raw);
  if (!parsed.success) throw badRequest("ID track tidak valid.", "INVALID_ID");
  return parsed.data;
}

tracksRouter.get("/", readGate, (req, res, next) => {
  try {
    const { items, total } = listTracks({
      q: typeof req.query.q === "string" ? req.query.q : undefined,
      sort: typeof req.query.sort === "string" ? req.query.sort : undefined,
      order: typeof req.query.order === "string" ? req.query.order : undefined,
      artist: typeof req.query.artist === "string" ? req.query.artist : undefined,
      status: typeof req.query.status === "string" ? req.query.status : undefined,
      favorite: req.query.favorite === "1",
      limit: Number(req.query.limit ?? 50),
      offset: Number(req.query.offset ?? 0),
    });
    res.setHeader("Cache-Control", "no-store");
    res.json({ items, total, limit: Number(req.query.limit ?? 50), offset: Number(req.query.offset ?? 0) });
  } catch (error) {
    next(error);
  }
});

tracksRouter.get("/:id", readGate, (req, res, next) => {
  try {
    const row = getTrackRow(requireId(req.params.id));
    if (!row) throw notFound("Track tidak ditemukan.", "TRACK_NOT_FOUND");
    res.json(mapTrack(row));
  } catch (error) {
    next(error);
  }
});

/** Byte-range streaming: required for seeking (iOS Safari especially). */
tracksRouter.get("/:id/stream", readGate, async (req, res, next) => {
  try {
    const id = requireId(req.params.id);
    const row = getTrackRow(id);
    if (!row) throw notFound("Track tidak ditemukan.", "TRACK_NOT_FOUND");
    if (row.status !== "ready") {
      throw new ApiError(409, "File lagu tidak tersedia di server.", "TRACK_UNAVAILABLE");
    }

    const filePath = path.join(dirs.audio, row.file_path);
    let size: number;
    try {
      size = (await fsp.stat(filePath)).size;
    } catch {
      throw notFound("File audio hilang dari disk.", "FILE_MISSING");
    }

    const baseHeaders = {
      "Content-Type": "audio/mpeg",
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=31536000, immutable",
      ETag: `"${row.id}-${size}"`,
      "Last-Modified": new Date(row.added_at).toUTCString(),
    };

    const range = req.headers.range;
    if (!range) {
      res.writeHead(200, { ...baseHeaders, "Content-Length": size });
      const stream = fs.createReadStream(filePath);
      stream.on("error", () => res.destroy());
      res.on("close", () => stream.destroy());
      stream.pipe(res);
      return;
    }

    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match) {
      res.writeHead(416, { ...baseHeaders, "Content-Range": `bytes */${size}` });
      res.end();
      return;
    }

    const [, startRaw, endRaw] = match;
    let start: number;
    let end: number;

    if (startRaw === "" && endRaw === "") {
      res.writeHead(416, { ...baseHeaders, "Content-Range": `bytes */${size}` });
      res.end();
      return;
    }
    if (startRaw === "") {
      const suffix = Number(endRaw);
      start = Math.max(0, size - suffix);
      end = size - 1;
    } else {
      start = Number(startRaw);
      end = endRaw === "" ? size - 1 : Number(endRaw);
    }

    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
      res.writeHead(416, { ...baseHeaders, "Content-Range": `bytes */${size}` });
      res.end();
      return;
    }
    end = Math.min(end, size - 1);
    const chunkSize = end - start + 1;

    res.writeHead(206, {
      ...baseHeaders,
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": chunkSize,
    });
    const stream = fs.createReadStream(filePath, { start, end });
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
  } catch (error) {
    next(error);
  }
});

tracksRouter.get("/:id/cover", readGate, (req, res, next) => {
  try {
    const row = getTrackRow(requireId(req.params.id));
    if (!row || !row.cover_path) throw notFound("Cover tidak ada.", "COVER_NOT_FOUND");
    const filePath = path.join(dirs.covers, row.cover_path);
    if (!fs.existsSync(filePath)) throw notFound("Cover hilang dari disk.", "COVER_NOT_FOUND");
    res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
    res.setHeader("Content-Type", "image/jpeg");
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    next(error);
  }
});

tracksRouter.get("/:id/peaks", readGate, async (req, res, next) => {
  try {
    const row = getTrackRow(requireId(req.params.id));
    if (!row || !row.peaks_path) throw notFound("Peaks tidak ada.", "PEAKS_NOT_FOUND");
    const filePath = path.join(dirs.peaks, row.peaks_path);
    if (!fs.existsSync(filePath)) throw notFound("Peaks hilang dari disk.", "PEAKS_NOT_FOUND");
    res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
    res.type("application/json").send(await fsp.readFile(filePath, "utf8"));
  } catch (error) {
    next(error);
  }
});

tracksRouter.get("/:id/download", readGate, (req, res, next) => {
  try {
    const row = getTrackRow(requireId(req.params.id));
    if (!row) throw notFound("Track tidak ditemukan.", "TRACK_NOT_FOUND");
    const filePath = path.join(dirs.audio, row.file_path);
    if (!fs.existsSync(filePath)) throw notFound("File audio hilang.", "FILE_MISSING");
    const safeName = `${row.artist ?? "Unknown Artist"} - ${row.title}`.replace(/[\\/:*?"<>|]/g, "_");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}.mp3"`);
    res.setHeader("Content-Type", "audio/mpeg");
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    next(error);
  }
});

tracksRouter.put("/:id/favorite", requireAdmin, (req, res, next) => {
  try {
    const id = requireId(req.params.id);
    const row = getTrackRow(id);
    if (!row) throw notFound("Track tidak ditemukan.", "TRACK_NOT_FOUND");
    const body = req.body as { favorite?: unknown };
    const favorite =
      typeof body.favorite === "boolean" ? body.favorite : row.favorite !== 1;
    db.prepare("UPDATE tracks SET favorite = ?, updated_at = ? WHERE id = ?").run(
      favorite ? 1 : 0,
      Date.now(),
      id,
    );
    res.json({ favorite });
  } catch (error) {
    next(error);
  }
});

tracksRouter.patch("/:id", requireAdmin, (req, res, next) => {
  try {
    const id = requireId(req.params.id);
    const body = req.body as { title?: string; artist?: string; album?: string | null; year?: number | null };
    const row = updateTrackMetadata(id, {
      title: typeof body.title === "string" ? body.title : undefined,
      artist: typeof body.artist === "string" ? body.artist : undefined,
      album: body.album === undefined ? undefined : body.album,
      year: body.year === undefined ? undefined : body.year,
    });
    res.json(mapTrack(row));
  } catch (error) {
    next(error);
  }
});

tracksRouter.delete("/:id", requireAdmin, async (req, res, next) => {
  try {
    await deleteTrack(requireId(req.params.id));
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});
