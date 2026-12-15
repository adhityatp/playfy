import fs from "node:fs/promises";
import path from "node:path";
import { config, dirs } from "../config.js";
import { ApiError } from "../lib/errors.js";
import { logEvent } from "../lib/log.js";
import { randomId } from "../lib/ids.js";
import { computePeaks, makeCoverJpg, probeAudio } from "./ffmpeg.js";
import { updateJob } from "./jobs.js";
import {
  assertQuota,
  deriveMetadata,
  findByYoutubeId,
  insertTrack,
} from "./library.js";
import { downloadAudio, probeYouTube } from "./ytdlp.js";

async function downloadThumbnail(url: string, dest: string): Promise<void> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; Playfy/0.1)",
      Referer: "https://www.youtube.com/",
    },
  });
  if (!response.ok) throw new Error(`thumbnail HTTP ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 1024) throw new Error("thumbnail terlalu kecil");
  await fs.writeFile(dest, buffer);
}

export async function runIngest(
  jobId: string,
  url: string,
  bitrate: string,
  signal: AbortSignal,
): Promise<string> {
  const workDir = path.join(dirs.tmp, `ingest-${jobId}`);
  await fs.mkdir(workDir, { recursive: true });

  try {
    updateJob(jobId, { status: "running", progress: 1, message: "Mengambil info video…" });
    const info = await probeYouTube(url, signal);

    const existing = findByYoutubeId(info.videoId);
    if (existing) {
      throw new ApiError(
        409,
        `Lagu ini sudah ada di library: "${existing.title}".`,
        "ALREADY_IN_LIBRARY",
      );
    }

    const maxSeconds = config.maxTrackMinutes * 60;
    if (info.durationSec > maxSeconds) {
      throw new ApiError(
        422,
        `Durasi ${Math.round(info.durationSec / 60)} menit melebihi batas ${config.maxTrackMinutes} menit.`,
        "TRACK_TOO_LONG",
      );
    }

    const kbps = bitrate === "V0" ? 245 : Number(bitrate) || 320;
    await assertQuota(Math.ceil((info.durationSec * kbps * 1000) / 8));

    updateJob(jobId, { progress: 4, message: "Mengunduh audio…" });
    const download = await downloadAudio({
      url,
      workDir,
      bitrate,
      signal,
      onProgress: (percent, message) => updateJob(jobId, { progress: percent, message }),
    });

    updateJob(jobId, { progress: 88, message: "Membaca metadata audio…" });
    const probe = await probeAudio(download.filePath);
    if (probe.durationMs < 500) {
      throw new ApiError(422, "Audio terlalu pendek (minimal 0,5 detik).", "AUDIO_TOO_SHORT");
    }

    const trackId = randomId(16);
    const fileName = `${trackId}.mp3`;
    const destAudio = path.join(dirs.audio, fileName);
    await fs.rename(download.filePath, destAudio);
    const stat = await fs.stat(destAudio);

    let coverFileName: string | null = null;
    if (info.thumbnail) {
      try {
        const rawThumb = path.join(workDir, "cover-src");
        await downloadThumbnail(info.thumbnail, rawThumb);
        coverFileName = `${trackId}.jpg`;
        await makeCoverJpg(rawThumb, path.join(dirs.covers, coverFileName));
        updateJob(jobId, { progress: 93, message: "Cover dibuat…" });
      } catch (error) {
        logEvent("ingest.cover.failed", { jobId, message: (error as Error).message });
        coverFileName = null;
      }
    }

    updateJob(jobId, { progress: 96, message: "Menghitung waveform…" });
    let peaksFileName: string | null = null;
    try {
      const peaks = await computePeaks(destAudio);
      if (peaks.length > 0) {
        peaksFileName = `${trackId}.json`;
        await fs.writeFile(
          path.join(dirs.peaks, peaksFileName),
          JSON.stringify({ version: 1, bins: peaks.length, peaks }),
        );
      }
    } catch (error) {
      logEvent("ingest.peaks.failed", { jobId, message: (error as Error).message });
    }

    const meta = deriveMetadata(info);
    insertTrack({
      id: trackId,
      youtubeId: info.videoId,
      title: meta.title,
      artist: meta.artist,
      artistKey: meta.artistKey,
      album: null,
      year: meta.year,
      durationMs: probe.durationMs || info.durationSec * 1000,
      bitrateKbps: probe.bitrateKbps,
      sizeBytes: stat.size,
      fileName,
      coverFileName,
      peaksFileName,
      sourceUrl: url,
    });

    logEvent("ingest.ok", {
      jobId,
      trackId,
      title: meta.title,
      artist: meta.artist,
      bitrateKbps: probe.bitrateKbps,
      sizeBytes: stat.size,
    });

    updateJob(jobId, { progress: 100, message: "Selesai — masuk library", trackId });
    return trackId;
  } catch (error) {
    if (signal.aborted) {
      throw new ApiError(499, "Job dibatalkan.", "JOB_CANCELED");
    }
    throw error;
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
