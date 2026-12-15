import { Router } from "express";
import fs from "node:fs";
import path from "node:path";
import { config, dirs, quotaBytes } from "../config.js";
import { db } from "../db/index.js";
import { readGate } from "../middleware/auth.js";
import type { Stats } from "../../../shared/types.js";
import { diskFreeBytes, ffmpegVersion, ytdlpVersion } from "./health.js";

export const statsRouter: Router = Router();

function count(sql: string): number {
  const row = db.prepare(sql).get() as { c?: number } | undefined;
  return Number(row?.c ?? 0);
}

function dirBytes(dir: string): number {
  let total = 0;
  if (!fs.existsSync(dir)) return 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    try {
      total += entry.isDirectory() ? dirBytes(full) : fs.statSync(full).size;
    } catch {
      // file removed while scanning
    }
  }
  return total;
}

statsRouter.get("/", readGate, async (_req, res) => {
  const tracks = count("SELECT COUNT(*) AS c FROM tracks");
  const ready = count("SELECT COUNT(*) AS c FROM tracks WHERE status = 'ready'");
  const missing = count("SELECT COUNT(*) AS c FROM tracks WHERE status = 'missing'");
  const artists = count("SELECT COUNT(DISTINCT artist_key) AS c FROM tracks");
  const groups = count("SELECT COUNT(*) AS c FROM groups");
  const plays = count("SELECT COUNT(*) AS c FROM plays");
  const durationRow = db.prepare("SELECT COALESCE(SUM(duration_ms), 0) AS c FROM tracks").get() as {
    c: number;
  };

  const audioFiles = fs.existsSync(dirs.audio)
    ? fs.readdirSync(dirs.audio).filter((f) => f.endsWith(".mp3")).length
    : 0;
  const orphans = Math.max(0, audioFiles - ready);
  const diskUsed = dirBytes(dirs.audio) + dirBytes(dirs.covers) + dirBytes(dirs.peaks);

  const [ytdlp, ffmpeg] = await Promise.all([ytdlpVersion(), ffmpegVersion()]);
  const body: Stats = {
    tracks,
    artists,
    groups,
    missing,
    orphans,
    plays,
    diskUsedBytes: diskUsed,
    diskFreeBytes: diskFreeBytes(),
    quotaBytes,
    quotaPercent: quotaBytes > 0 ? Math.min(999, Math.round((diskUsed / quotaBytes) * 100)) : 0,
    totalDurationMs: Number(durationRow?.c ?? 0),
    versions: {
      ytdlp,
      ffmpeg,
      node: process.version.replace(/^v/, ""),
    },
  };
  res.setHeader("Cache-Control", "no-store");
  res.json(body);
});
