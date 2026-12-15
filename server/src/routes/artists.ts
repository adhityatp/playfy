import { Router } from "express";
import { badRequest } from "../lib/errors.js";
import { readGate, requireAdmin } from "../middleware/auth.js";
import { artistTracks, getArtist, listArtists, mergeArtist, renameArtist } from "../services/artists.js";

export const artistsRouter: Router = Router();

function readString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

artistsRouter.get("/", readGate, (req, res, next) => {
  try {
    const items = listArtists({
      sort: readString(req.query.sort),
      limit: Number(req.query.limit ?? 200),
    });
    res.setHeader("Cache-Control", "no-store");
    res.json({ items, total: items.length });
  } catch (error) {
    next(error);
  }
});

artistsRouter.get("/:key", readGate, (req, res, next) => {
  try {
    const artist = getArtist(req.params.key);
    if (!artist) {
      res.status(404).json({ error: "Artis tidak ditemukan.", code: "ARTIST_NOT_FOUND" });
      return;
    }
    const { items } = artistTracks(req.params.key, { sort: "added", limit: 50 });
    res.setHeader("Cache-Control", "no-store");
    res.json({ ...artist, tracks: items });
  } catch (error) {
    next(error);
  }
});

artistsRouter.get("/:key/tracks", readGate, (req, res, next) => {
  try {
    const result = artistTracks(req.params.key, {
      sort: readString(req.query.sort),
      limit: Number(req.query.limit ?? 50),
      offset: Number(req.query.offset ?? 0),
    });
    res.setHeader("Cache-Control", "no-store");
    res.json({ ...result, limit: Number(req.query.limit ?? 50), offset: Number(req.query.offset ?? 0) });
  } catch (error) {
    next(error);
  }
});

artistsRouter.patch("/:key", requireAdmin, (req, res, next) => {
  try {
    const body = req.body as { name?: unknown; mergeInto?: unknown };
    if (typeof body.mergeInto === "string" && body.mergeInto.trim().length > 0) {
      res.json(mergeArtist(req.params.key, body.mergeInto.trim()));
      return;
    }
    if (typeof body.name !== "string") {
      throw badRequest("Kirim {name} untuk rename atau {mergeInto} untuk merge.", "INVALID_PATCH");
    }
    res.json(renameArtist(req.params.key, body.name));
  } catch (error) {
    next(error);
  }
});
