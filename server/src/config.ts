import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
/** Resolves to /root/playfy both in dev (server/src) and prod (server/dist). */
export const projectRoot = path.resolve(here, "../..");

try {
  process.loadEnvFile(path.join(projectRoot, ".env"));
} catch {
  // .env is optional in dev; config falls back to defaults.
}

function readInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function readBool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  return raw === "1" || raw.toLowerCase() === "true";
}

function readPath(name: string, fallback: string): string {
  const raw = process.env[name];
  if (!raw) return fallback;
  return path.isAbsolute(raw) ? raw : path.resolve(projectRoot, raw);
}

const dataDir = readPath("DATA_DIR", path.join(projectRoot, "storage"));
const dbPath = readPath("DB_PATH", path.join(projectRoot, "data/playfy.db"));

export const config = {
  port: readInt("PORT", 3010),
  host: process.env.HOST || "0.0.0.0",
  projectRoot,
  dataDir,
  dbPath,
  logDir: path.join(projectRoot, "logs"),
  clientDist: path.join(projectRoot, "client/dist"),

  quotaGb: Math.max(1, readInt("QUOTA_GB", 8)),
  audioBitrate: (process.env.AUDIO_BITRATE || "320").toUpperCase(),
  maxTrackMinutes: Math.max(1, readInt("MAX_TRACK_MINUTES", 15)),
  maxConcurrentJobs: Math.max(1, readInt("MAX_CONCURRENT_JOBS", 2)),

  authUser: process.env.AUTH_USER || "admin",
  authPassword: process.env.AUTH_PASSWORD || "",
  authPasswordHash: process.env.AUTH_PASSWORD_HASH || "",
  sessionSecret: process.env.SESSION_SECRET || "",
  captchaSecret: process.env.CAPTCHA_SECRET || "",
  captchaTtlSec: Math.max(60, readInt("CAPTCHA_TTL_SECONDS", 300)),

  requireAuthForRead: readBool("REQUIRE_AUTH_FOR_READ", false),

  ytdlpPath: readPath("YTDLP_PATH", path.join(projectRoot, "bin/yt-dlp")),
  ffmpegPath: process.env.FFMPEG_PATH || "ffmpeg",
  cookiesFile: process.env.YTDLP_COOKIES_FILE
    ? readPath("YTDLP_COOKIES_FILE", process.env.YTDLP_COOKIES_FILE)
    : null,
} as const;

export const quotaBytes = config.quotaGb * 1024 ** 3;

/** Directory layout used by storage services. */
export const dirs = {
  audio: path.join(dataDir, "library/audio"),
  covers: path.join(dataDir, "library/covers"),
  peaks: path.join(dataDir, "library/peaks"),
  tmp: path.join(dataDir, "tmp"),
  orphans: path.join(dataDir, "tmp/orphans"),
  backups: path.join(projectRoot, "data/backup"),
} as const;

export function ensureDirs(): void {
  for (const dir of [path.dirname(config.dbPath), ...Object.values(dirs)]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function assertSecrets(): string[] {
  const problems: string[] = [];
  if (config.sessionSecret.length < 16) problems.push("SESSION_SECRET kosong/terlalu pendek");
  if (config.captchaSecret.length < 16) problems.push("CAPTCHA_SECRET kosong/terlalu pendek");
  if (!config.authPassword && !config.authPasswordHash) {
    problems.push("AUTH_PASSWORD atau AUTH_PASSWORD_HASH belum diisi");
  }
  return problems;
}
