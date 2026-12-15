import { Router } from "express";
import { execFile } from "node:child_process";
import fs from "node:fs";
import { config } from "../config.js";
import { dbPing } from "../db/index.js";
import type { Health } from "../../../shared/types.js";

export const healthRouter: Router = Router();

const startedAt = Date.now();
const versionCache = new Map<string, { value: string | null; at: number }>();

function runVersion(binary: string, args: string[], parse?: (out: string) => string | null): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(binary, args, { timeout: 4000 }, (error, stdout, stderr) => {
      if (error) {
        resolve(null);
        return;
      }
      const text = `${stdout}${stderr}`.trim();
      resolve(parse ? parse(text) : text.split("\n")[0] ?? null);
    });
  });
}

async function cachedVersion(
  key: string,
  binary: string,
  args: string[],
  parse?: (out: string) => string | null,
): Promise<string | null> {
  const hit = versionCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  const value = await runVersion(binary, args, parse);
  versionCache.set(key, { value, at: Date.now() });
  return value;
}

export function ytdlpVersion(): Promise<string | null> {
  return cachedVersion("ytdlp", config.ytdlpPath, ["--version"]);
}

export function ffmpegVersion(): Promise<string | null> {
  return cachedVersion("ffmpeg", config.ffmpegPath, ["-version"], (out) => {
    const match = out.match(/ffmpeg version\s+(\S+)/i);
    return match?.[1] ?? out.split("\n")[0] ?? null;
  });
}

export function diskFreeBytes(): number {
  try {
    const stat = fs.statfsSync(config.dataDir);
    return Number(stat.bavail) * Number(stat.bsize);
  } catch {
    return 0;
  }
}

healthRouter.get("/", async (_req, res) => {
  const [ytdlp, ffmpeg] = await Promise.all([ytdlpVersion(), ffmpegVersion()]);
  const body: Health = {
    ok: dbPing(),
    uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
    db: dbPing() ? "ok" : "error",
    ytdlp,
    ffmpeg,
    diskFreeBytes: diskFreeBytes(),
  };
  res.status(body.ok ? 200 : 503).json(body);
});
