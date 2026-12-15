import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { ApiError } from "../lib/errors.js";

export interface YouTubeInfo {
  videoId: string;
  title: string;
  uploader: string | null;
  channel: string | null;
  track: string | null;
  artist: string | null;
  durationSec: number;
  thumbnail: string | null;
  uploadDate: string | null;
}

export interface DownloadResult {
  filePath: string;
}

function friendlyError(stderr: string): string {
  const text = stderr.trim();
  const lower = text.toLowerCase();

  if (lower.includes("sign in to confirm") || lower.includes("not a bot")) {
    return "YouTube meminta verifikasi (anti-bot). Perbarui yt-dlp atau sediakan cookies (YTDLP_COOKIES_FILE), lalu coba lagi.";
  }
  if (lower.includes("private video")) return "Video ini privat dan tidak bisa diunduh.";
  if (lower.includes("members-only") || lower.includes("join this channel")) {
    return "Video khusus member channel — tidak bisa diunduh.";
  }
  if (lower.includes("video unavailable") || lower.includes("has been removed")) {
    return "Video tidak tersedia atau sudah dihapus.";
  }
  if (lower.includes("age") && lower.includes("restricted")) {
    return "Video dibatasi usia. Butuh cookies akun atau upload manual.";
  }
  if (lower.includes("is not a valid url")) return "URL YouTube tidak valid.";
  if (lower.includes("requested format is not available")) {
    return "Format audio tidak tersedia untuk video ini. Coba perbarui yt-dlp.";
  }
  if (lower.includes("http error 429")) {
    return "YouTube membatasi permintaan (429). Tunggu beberapa menit lalu coba lagi.";
  }

  const tail = text.split("\n").filter(Boolean).slice(-3).join(" ");
  return tail ? `Gagal memproses video: ${tail.slice(0, 400)}` : "Gagal memproses video dari YouTube.";
}

interface RunOptions {
  args: string[];
  signal?: AbortSignal;
  timeoutMs?: number;
  onStderr?: (chunk: string) => void;
  onStdout?: (chunk: string) => void;
}

function runYtdlp(options: RunOptions): Promise<{ stdout: string; stderr: string }> {
  const { args, signal, timeoutMs = 15 * 60_000, onStderr, onStdout } = options;
  return new Promise((resolve, reject) => {
    const child = spawn(config.ytdlpPath, args, {
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      if (!settled) {
        settled = true;
        reject(new ApiError(504, "Proses yt-dlp melebihi batas waktu.", "YTDLP_TIMEOUT"));
      }
    }, timeoutMs);

    const onAbort = () => {
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 3000).unref();
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    child.stdout.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stdout += text;
      onStdout?.(text);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stderr += text;
      onStderr?.(text);
    });

    child.on("error", (error) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (settled) return;
      settled = true;
      reject(new ApiError(500, `Tidak bisa menjalankan yt-dlp: ${error.message}`, "YTDLP_SPAWN"));
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (settled) return;
      settled = true;
      if (signal?.aborted) {
        reject(new ApiError(499, "Job dibatalkan.", "JOB_CANCELED"));
        return;
      }
      if (code !== 0) {
        reject(new ApiError(502, friendlyError(stderr), "YTDLP_FAILED"));
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

export async function probeYouTube(url: string, signal?: AbortSignal): Promise<YouTubeInfo> {
  const args = [
    "--no-playlist",
    "--skip-download",
    "--no-warnings",
    "--dump-single-json",
  ];
  if (config.cookiesFile) args.push("--cookies", config.cookiesFile);
  args.push(url);

  const { stdout } = await runYtdlp({ args, signal, timeoutMs: 90_000 });
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(stdout) as Record<string, unknown>;
  } catch {
    throw new ApiError(502, "Output yt-dlp tidak bisa dibaca.", "YTDLP_PARSE");
  }

  const durationRaw = Number(parsed.duration ?? 0);
  const thumbnails = Array.isArray(parsed.thumbnails)
    ? (parsed.thumbnails as Array<{ url?: string; width?: number }>)
    : [];
  const bestThumb =
    thumbnails
      .filter((t) => typeof t.url === "string")
      .sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url ??
    (typeof parsed.thumbnail === "string" ? parsed.thumbnail : null);

  const info: YouTubeInfo = {
    videoId: String(parsed.id ?? ""),
    title: String(parsed.title ?? "Tanpa judul"),
    uploader: typeof parsed.uploader === "string" ? parsed.uploader : null,
    channel: typeof parsed.channel === "string" ? parsed.channel : null,
    track: typeof parsed.track === "string" ? parsed.track : null,
    artist: typeof parsed.artist === "string" ? parsed.artist : null,
    durationSec: Number.isFinite(durationRaw) ? Math.round(durationRaw) : 0,
    thumbnail: bestThumb,
    uploadDate: typeof parsed.upload_date === "string" ? parsed.upload_date : null,
  };

  if (!info.videoId) throw new ApiError(502, "Video ID tidak terdeteksi.", "YTDLP_PARSE");
  if (info.durationSec <= 0) throw new ApiError(422, "Durasi video tidak valid.", "VIDEO_NO_DURATION");
  return info;
}

export interface DownloadOptions {
  url: string;
  workDir: string;
  bitrate: string; // "320" | "V0" | ...
  signal?: AbortSignal;
  onProgress: (percent: number, message: string) => void;
}

export async function downloadAudio(options: DownloadOptions): Promise<DownloadResult> {
  const { url, workDir, bitrate, signal, onProgress } = options;
  await fs.mkdir(workDir, { recursive: true });

  const quality = bitrate === "V0" ? "0" : `${bitrate}K`;
  const args = [
    "--no-playlist",
    "--no-warnings",
    "--newline",
    "--no-simulate",
    "-f",
    "bestaudio/best",
    "--extract-audio",
    "--audio-format",
    "mp3",
    "--audio-quality",
    quality,
    "--embed-metadata",
    "--no-part",
    "-o",
    path.join(workDir, "audio.%(ext)s"),
  ];
  if (config.cookiesFile) args.push("--cookies", config.cookiesFile);
  args.push(url);

  let lastPercent = -1;
  let phase: "download" | "convert" = "download";

  await runYtdlp({
    args,
    signal,
    onStderr: (text) => {
      const matches = [...text.matchAll(/\[download\]\s+(\d+(?:\.\d+)?)%/g)];
      if (matches.length > 0) {
        const percent = Number(matches[matches.length - 1][1]);
        if (Number.isFinite(percent) && Math.floor(percent) !== lastPercent) {
          lastPercent = Math.floor(percent);
          onProgress(Math.min(85, Math.round(percent * 0.85)), `Mengunduh audio ${percent.toFixed(0)}%`);
        }
        return;
      }
      if (text.includes("[ExtractAudio]") || text.includes("[Metadata]")) {
        if (phase === "download") {
          phase = "convert";
          onProgress(88, "Mengonversi ke MP3…");
        }
      }
    },
  });

  const files = await fs.readdir(workDir);
  const mp3 = files.find((file) => file.endsWith(".mp3"));
  if (!mp3) throw new ApiError(502, "File MP3 tidak dihasilkan.", "YTDLP_NO_OUTPUT");
  return { filePath: path.join(workDir, mp3) };
}
