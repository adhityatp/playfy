import { Router } from "express";
import { z } from "zod";
import { BITRATES, MAX_URLS_PER_SUBMIT } from "../../../shared/constants.js";
import { config } from "../config.js";
import { ApiError, badRequest } from "../lib/errors.js";
import { logEvent } from "../lib/log.js";
import { parseYoutubeUrl } from "../lib/validate.js";
import { requireAdmin } from "../middleware/auth.js";
import { createJob, enqueue } from "../services/jobs.js";
import { findByYoutubeId } from "../services/library.js";
import { runIngest } from "../services/ingest.js";

export const ingestRouter: Router = Router();

const bodySchema = z.object({
  urls: z.array(z.string().min(5).max(2048)).min(1).max(MAX_URLS_PER_SUBMIT),
  bitrate: z.union([z.number(), z.string()]).optional(),
});

function normalizeBitrate(raw: number | string | undefined): string {
  if (raw === undefined) return config.audioBitrate;
  const value = String(raw).toUpperCase();
  const allowed = BITRATES.map((item) => String(item).toUpperCase());
  if (!allowed.includes(value)) return config.audioBitrate;
  return value;
}

ingestRouter.post("/youtube", requireAdmin, (req, res, next) => {
  try {
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest(
        `Kirim 1–${MAX_URLS_PER_SUBMIT} URL YouTube di field "urls".`,
        "VALIDATION_ERROR",
      );
    }

    const bitrate = normalizeBitrate(parsed.data.bitrate);
    const jobs: Array<{ jobId: string; url: string; videoId: string; status: string }> = [];
    const rejected: Array<{ url: string; code: string; error: string }> = [];
    const seen = new Set<string>();

    for (const raw of parsed.data.urls) {
      const url = raw.trim();
      if (!url) continue;

      const parsedUrl = parseYoutubeUrl(url);
      if (!parsedUrl) {
        rejected.push({ url, code: "URL_INVALID", error: "Bukan URL YouTube yang valid." });
        continue;
      }
      if (parsedUrl.isPlaylist) {
        rejected.push({
          url,
          code: "PLAYLIST_NOT_SUPPORTED",
          error: "Playlist belum didukung — kirim link video satu per satu.",
        });
        continue;
      }
      if (seen.has(parsedUrl.videoId)) {
        rejected.push({ url, code: "DUPLICATE_IN_SUBMIT", error: "URL yang sama dikirim dua kali." });
        continue;
      }
      seen.add(parsedUrl.videoId);

      const existing = findByYoutubeId(parsedUrl.videoId);
      if (existing) {
        rejected.push({
          url,
          code: "ALREADY_IN_LIBRARY",
          error: `Sudah ada di library: "${existing.title}".`,
        });
        continue;
      }

      const job = createJob("youtube", url);
      enqueue(job.id, (signal) => runIngest(job.id, url, bitrate, signal));
      jobs.push({ jobId: job.id, url, videoId: parsedUrl.videoId, status: job.status });
    }

    if (jobs.length === 0 && rejected.length > 0) {
      throw new ApiError(409, rejected[0].error, rejected[0].code);
    }

    logEvent("ingest.queued", { jobs: jobs.length, rejected: rejected.length, bitrate });
    res.status(202).json({ jobs, rejected, bitrate });
  } catch (error) {
    next(error);
  }
});
