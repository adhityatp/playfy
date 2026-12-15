import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { config, dirs } from "../config.js";
import { db } from "../db/index.js";
import { logEvent } from "../lib/log.js";
import { randomId } from "../lib/ids.js";
import type { Job, JobKind, JobStatus } from "../../../shared/types.js";

interface StoredJob extends Job {
  controller: AbortController;
}

const jobs = new Map<string, StoredJob>();
const bus = new EventEmitter();
bus.setMaxListeners(0);

const queue: string[] = [];
let running = 0;

type Runner = (signal: AbortSignal) => Promise<string | null>;
const runners = new Map<string, Runner>();

function rowToJob(row: Record<string, unknown>): Omit<Job, never> {
  return {
    id: String(row.id),
    kind: row.kind as JobKind,
    status: row.status as JobStatus,
    progress: Number(row.progress ?? 0),
    message: String(row.message ?? ""),
    sourceUrl: (row.source_url as string | null) ?? null,
    trackId: (row.track_id as string | null) ?? null,
    error: (row.error as string | null) ?? null,
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

export function createJob(kind: JobKind, sourceUrl: string | null, message = "Menunggu antrean…"): Job {
  const now = Date.now();
  const id = randomId(16);
  const job: StoredJob = {
    id,
    kind,
    status: "queued",
    progress: 0,
    message,
    sourceUrl,
    trackId: null,
    error: null,
    createdAt: now,
    updatedAt: now,
    controller: new AbortController(),
  };
  jobs.set(id, job);
  db.prepare(
    `INSERT INTO jobs (id, kind, status, progress, message, source_url, track_id, error, created_at, updated_at)
     VALUES (?, ?, 'queued', 0, ?, ?, NULL, NULL, ?, ?)`,
  ).run(id, kind, message, sourceUrl, now, now);
  emit(job);
  return toPublic(job);
}

function toPublic(job: StoredJob): Job {
  return {
    id: job.id,
    kind: job.kind,
    status: job.status,
    progress: job.progress,
    message: job.message,
    sourceUrl: job.sourceUrl,
    trackId: job.trackId,
    error: job.error,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

function emit(job: StoredJob): void {
  bus.emit(`job:${job.id}`, toPublic(job));
  bus.emit("any", toPublic(job));
}

export function getJob(id: string): Job | undefined {
  const job = jobs.get(id);
  if (job) return toPublic(job);
  const row = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return row ? rowToJob(row) : undefined;
}

export function listJobs(limit = 20, activeOnly = false): Job[] {
  const rows = activeOnly
    ? (db
        .prepare(
          "SELECT * FROM jobs WHERE status IN ('queued','running') ORDER BY created_at ASC LIMIT ?",
        )
        .all(limit) as Array<Record<string, unknown>>)
    : (db
        .prepare("SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?")
        .all(limit) as Array<Record<string, unknown>>);
  return rows.map(rowToJob);
}

export function updateJob(id: string, patch: Partial<Omit<Job, "id" | "kind" | "createdAt">>): void {
  const job = jobs.get(id);
  const now = Date.now();
  if (job) {
    Object.assign(job, patch, { updatedAt: now });
    db.prepare(
      `UPDATE jobs SET status = ?, progress = ?, message = ?, track_id = ?, error = ?, updated_at = ? WHERE id = ?`,
    ).run(
      job.status,
      job.progress,
      job.message,
      job.trackId,
      job.error,
      now,
      id,
    );
    emit(job);
    return;
  }
  // job not in memory (e.g. after restart) — mirror to DB only
  const existing = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return;
  const merged = rowToJob(existing);
  const next = { ...merged, ...patch, updatedAt: now };
  db.prepare(
    `UPDATE jobs SET status = ?, progress = ?, message = ?, track_id = ?, error = ?, updated_at = ? WHERE id = ?`,
  ).run(next.status, next.progress, next.message, next.trackId, next.error, now, id);
}

export function subscribe(id: string, listener: (job: Job) => void): () => void {
  const event = `job:${id}`;
  bus.on(event, listener);
  return () => bus.off(event, listener);
}

export function enqueue(jobId: string, runner: Runner): void {
  runners.set(jobId, runner);
  queue.push(jobId);
  pump();
}

function pump(): void {
  while (running < config.maxConcurrentJobs && queue.length > 0) {
    const jobId = queue.shift();
    if (!jobId) break;
    const job = jobs.get(jobId);
    const runner = runners.get(jobId);
    if (!job || !runner) continue;
    if (job.status === "canceled") {
      runners.delete(jobId);
      continue;
    }

    running += 1;
    updateJob(jobId, { status: "running", progress: 1, message: "Memulai…" });

    runner(job.controller.signal)
      .then((trackId) => {
        updateJob(jobId, {
          status: "ready",
          progress: 100,
          message: "Selesai — masuk library",
          trackId,
        });
        logEvent("job.ready", { jobId, trackId });
      })
      .catch((error: unknown) => {
        const aborted = job.controller.signal.aborted;
        const message = error instanceof Error ? error.message : String(error);
        updateJob(jobId, {
          status: aborted ? "canceled" : "error",
          message: aborted ? "Dibatalkan." : message,
          error: aborted ? null : message,
        });
        logEvent("job.failed", { jobId, aborted, message });
      })
      .finally(() => {
        running -= 1;
        runners.delete(jobId);
        jobs.delete(jobId);
        pump();
      });
  }
}

export function cancelJob(id: string): boolean {
  const job = jobs.get(id);
  if (!job) {
    const row = db.prepare("SELECT status FROM jobs WHERE id = ?").get(id) as
      | { status: string }
      | undefined;
    if (!row || (row.status !== "queued" && row.status !== "running")) return false;
    db.prepare("UPDATE jobs SET status = 'canceled', updated_at = ? WHERE id = ?").run(Date.now(), id);
    return true;
  }
  job.controller.abort();
  updateJob(id, { status: "canceled", message: "Dibatalkan." });
  const index = queue.indexOf(id);
  if (index >= 0) queue.splice(index, 1);
  return true;
}

/** On boot: nothing can still be running, so flag leftovers for the UI. */
export function markInterruptedOnBoot(): number {
  const result = db
    .prepare(
      "UPDATE jobs SET status = 'interrupted', message = 'Terputus karena server restart', updated_at = ? WHERE status IN ('queued','running')",
    )
    .run(Date.now());
  return Number(result.changes ?? 0);
}

export async function cleanupTmpOnBoot(): Promise<number> {
  let removed = 0;
  try {
    const entries = await fs.readdir(dirs.tmp, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name === "orphans") continue;
      await fs.rm(path.join(dirs.tmp, entry.name), { recursive: true, force: true });
      removed += 1;
    }
  } catch {
    // tmp missing is fine
  }
  return removed;
}

export function activeCount(): number {
  return running;
}
