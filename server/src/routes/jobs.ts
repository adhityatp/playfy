import { Router } from "express";
import { requireAdmin } from "../middleware/auth.js";
import { badRequest, notFound } from "../lib/errors.js";
import { cancelJob, getJob, listJobs, subscribe } from "../services/jobs.js";
import type { Job } from "../../../shared/types.js";

export const jobsRouter: Router = Router();

jobsRouter.get("/", (req, res) => {
  const activeOnly = req.query.active === "1";
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
  res.setHeader("Cache-Control", "no-store");
  res.json({ items: listJobs(limit, activeOnly) });
});

jobsRouter.get("/:id", (req, res, next) => {
  const job = getJob(req.params.id);
  if (!job) {
    next(notFound("Job tidak ditemukan.", "JOB_NOT_FOUND"));
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  res.json(job);
});

function isTerminal(status: Job["status"]): boolean {
  return status === "ready" || status === "error" || status === "interrupted" || status === "canceled";
}

jobsRouter.get("/:id/events", (req, res, next) => {
  const initial = getJob(req.params.id);
  if (!initial) {
    next(notFound("Job tidak ditemukan.", "JOB_NOT_FOUND"));
    return;
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const send = (event: string, data: unknown): void => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const heartbeat = setInterval(() => res.write(": ping\n\n"), 15_000);

  const finish = (job: Job): void => {
    if (job.status === "ready") {
      send("done", { status: job.status, trackId: job.trackId });
    } else {
      send("failed", {
        status: job.status,
        error: job.error ?? job.message,
      });
    }
    cleanup();
  };

  const unsubscribe = subscribe(initial.id, (job) => {
    if (isTerminal(job.status)) {
      finish(job);
      return;
    }
    send("progress", {
      status: job.status,
      progress: job.progress,
      message: job.message,
    });
  });

  function cleanup(): void {
    clearInterval(heartbeat);
    unsubscribe();
    res.end();
  }

  res.on("close", cleanup);
  if (isTerminal(initial.status)) {
    finish(initial);
    return;
  }
  send("state", {
    status: initial.status,
    progress: initial.progress,
    message: initial.message,
  });
});

jobsRouter.delete("/:id", requireAdmin, (req, res, next) => {
  const id = req.params.id;
  if (!id) {
    next(badRequest("ID job tidak valid."));
    return;
  }
  const canceled = cancelJob(id);
  if (!canceled) {
    next(notFound("Job tidak ditemukan atau sudah selesai.", "JOB_NOT_CANCELABLE"));
    return;
  }
  res.status(204).end();
});
