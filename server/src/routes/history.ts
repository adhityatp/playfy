import { Router } from "express";
import type { Request } from "express";
import { badRequest, tooMany } from "../lib/errors.js";
import { readGate } from "../middleware/auth.js";
import { listHistory, recentlyPlayed, recordPlay } from "../services/history.js";

export const historyRouter: Router = Router();

/** 60 writes / minute / IP — cheap in-memory guard, resets on restart. */
const WINDOW_MS = 60_000;
const LIMIT = 60;
const hits = new Map<string, { count: number; resetAt: number }>();

function allow(req: Request): boolean {
  const key = req.ip ?? "unknown";
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (entry.count >= LIMIT) return false;
  entry.count += 1;
  return true;
}

historyRouter.post("/", (req, res, next) => {
  try {
    if (!allow(req)) throw tooMany("Terlalu banyak request history.", "TOO_MANY_ATTEMPTS");
    const body = req.body as { trackId?: unknown; msPlayed?: unknown; context?: unknown };
    if (typeof body.trackId !== "string" || body.trackId.length === 0) {
      throw badRequest("trackId wajib diisi.", "INVALID_HISTORY");
    }
    recordPlay({
      trackId: body.trackId,
      msPlayed: Number(body.msPlayed ?? 0),
      context: typeof body.context === "string" ? body.context : null,
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

historyRouter.get("/", readGate, (req, res, next) => {
  try {
    const limit = Number(req.query.limit ?? 50);
    if (req.query.recent === "1") {
      res.setHeader("Cache-Control", "no-store");
      res.json({ items: recentlyPlayed(limit) });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ items: listHistory(limit) });
  } catch (error) {
    next(error);
  }
});
