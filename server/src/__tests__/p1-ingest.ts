/**
 * P1 end-to-end test — real YouTube downloads through the real Express app.
 * Run: cd server && npx tsx src/__tests__/p1-ingest.ts
 *
 * Prasyarat: 3 video uji BELUM ada di library (kalau sudah, hapus dulu — kalau tidak,
 * submit akan ditolak ALREADY_IN_LIBRARY dan tes gagal pada check pertama).
 * Tes ini sengaja menyisakan lagu hasil unduhan sebagai data demo.
 */
import fs from "node:fs";
import path from "node:path";
import { createApp } from "../app.js";
import { config, dirs, ensureDirs } from "../config.js";
import { migrate } from "../db/migrate.js";
import { db } from "../db/index.js";
import { captchaStore } from "../middleware/captcha.js";
import { probeAudio } from "../services/ffmpeg.js";
import type { Track } from "../../../shared/types.js";

const results: Array<{ name: string; ok: boolean; detail: string }> = [];

function check(name: string, ok: boolean, detail = ""): void {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function decodePayload(token: string): { jti?: string } {
  return JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8"));
}

async function main(): Promise<void> {
  ensureDirs();
  migrate();

  const app = createApp();
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const base = `http://127.0.0.1:${port}`;

  async function json(pathname: string, init: RequestInit = {}): Promise<{ status: number; body: any; headers: Headers }> {
    const response = await fetch(`${base}${pathname}`, init);
    const text = await response.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    return { status: response.status, body, headers: response.headers };
  }

  // --- login (real captcha flow) ---
  const cap = await json("/api/auth/captcha");
  const captchaId = (cap.body as { captchaId: string }).captchaId;
  const jti = decodePayload(captchaId).jti ?? "";
  const code = captchaStore.get(jti)?.code ?? "";
  const login = await json("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: config.authUser,
      password: config.authPassword,
      captchaId,
      captchaAnswer: code,
    }),
  });
  const cookie = login.headers.getSetCookie()[0]?.split(";")[0] ?? "";
  check("login admin", login.status === 200 && cookie.length > 0, `status=${login.status}`);

  const urls = [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtu.be/fJ9rUzIMcZQ",
    "https://www.youtube.com/shorts/kJQP7kiw5Fk",
  ];

  const submit = await json("/api/ingest/youtube", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ urls, bitrate: 320 }),
  });
  check(
    "submit 3 URL → 202 + 3 job",
    submit.status === 202 && Array.isArray(submit.body?.jobs) && submit.body.jobs.length === 3,
    `status=${submit.status} jobs=${submit.body?.jobs?.length} rejected=${submit.body?.rejected?.length}`,
  );
  if (!submit.body?.jobs?.length) {
    throw new Error(`submit gagal: ${JSON.stringify(submit.body)}`);
  }

  // --- SSE delivers progress for the first job ---
  const firstJobId = submit.body.jobs[0].jobId as string;
  const sseController = new AbortController();
  let sawSse = false;
  const ssePromise = (async () => {
    const response = await fetch(`${base}/api/jobs/${firstJobId}/events`, {
      headers: { Accept: "text/event-stream" },
      signal: sseController.signal,
    });
    const reader = response.body?.getReader();
    if (!reader) return;
    const decoder = new TextDecoder();
    const started = Date.now();
    while (Date.now() - started < 12_000) {
      const { value, done } = await reader.read();
      if (done) break;
      const text = decoder.decode(value);
      if (text.includes("event:")) {
        sawSse = true;
        break;
      }
    }
    sseController.abort();
  })().catch(() => undefined);

  // --- wait for all jobs ---
  const jobIds: string[] = submit.body.jobs.map((job: { jobId: string }) => job.jobId);
  const finished = new Map<string, { status: string; progress: number; message: string; trackId: string | null }>();
  const deadline = Date.now() + 5 * 60_000;
  while (Date.now() < deadline) {
    for (const id of jobIds) {
      if (finished.has(id)) continue;
      const job = await json(`/api/jobs/${id}`);
      const status = job.body?.status as string;
      if (status === "ready" || status === "error" || status === "canceled" || status === "interrupted") {
        finished.set(id, job.body);
        console.log(
          `  job ${id.slice(0, 6)} → ${status} ${status === "ready" ? "" : `(${job.body?.error ?? job.body?.message})`}`,
        );
      }
    }
    if (finished.size === jobIds.length) break;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  await ssePromise;

  const ready = [...finished.values()].filter((job) => job.status === "ready");
  check(
    "3 job selesai ready",
    ready.length === 3,
    `${ready.length}/3 · status=${[...finished.values()].map((j) => j.status).join(",")}`,
  );
  check("SSE mengirim event progress/state", sawSse, "");

  // --- DB + files ---
  const rows = db
    .prepare("SELECT * FROM tracks ORDER BY added_at DESC LIMIT 3")
    .all()
    .map((row) => row as unknown as Record<string, string | number | null>);
  check("3 row di tabel tracks", rows.length === 3, `rows=${rows.length}`);

  const audioDir = fs.readdirSync(dirs.audio).filter((file) => file.endsWith(".mp3"));
  check("3 file mp3 di library/audio", audioDir.length >= 3, `files=${audioDir.length}`);

  const bitrates: number[] = [];
  let artistKeysOk = 0;
  for (const row of rows) {
    const id = String(row.id);
    const filePath = path.join(dirs.audio, String(row.file_path));
    if (fs.existsSync(filePath)) {
      const probe = await probeAudio(filePath);
      bitrates.push(probe.bitrateKbps);
    }
    if (typeof row.artist_key === "string" && row.artist_key.length > 1) artistKeysOk += 1;
  }
  check(
    "bitrate ≈320 kbps (ffprobe)",
    bitrates.length === 3 && bitrates.every((value) => value >= 300 && value <= 330),
    `bitrates=${bitrates.join(",")}`,
  );
  check("artist_key terisi (auto grouping)", artistKeysOk === 3, `ok=${artistKeysOk}/3`);

  const covers = fs.readdirSync(dirs.covers).filter((file) => file.endsWith(".jpg"));
  const peaks = fs.readdirSync(dirs.peaks).filter((file) => file.endsWith(".json"));
  check("cover jpg dibuat", covers.length >= 3, `covers=${covers.length}`);
  check("peaks json 800 bin dibuat", peaks.length >= 3, `peaks=${peaks.length}`);
  if (peaks.length > 0) {
    const parsed = JSON.parse(fs.readFileSync(path.join(dirs.peaks, peaks[0]), "utf8")) as {
      bins: number;
      peaks: number[];
    };
    check("peaks berisi 800 nilai", parsed.bins === 800 && parsed.peaks.length === 800, `bins=${parsed.bins}`);
  }

  // --- duplicate handling ---
  const dup = await json("/api/ingest/youtube", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ urls: [urls[0]] }),
  });
  check(
    "submit duplikat → 409 ALREADY_IN_LIBRARY",
    dup.status === 409 && dup.body?.code === "ALREADY_IN_LIBRARY",
    `status=${dup.status} code=${dup.body?.code}`,
  );

  // --- library + range streaming ---
  const list = await json("/api/tracks?limit=10&sort=added");
  const items = (list.body?.items ?? []) as Track[];
  check("GET /api/tracks mengembalikan 3 track", list.status === 200 && items.length === 3, `total=${list.body?.total}`);

  const first = items[0];
  if (first) {
    const range = await fetch(`${base}/api/tracks/${first.id}/stream`, {
      headers: { Range: "bytes=1000000-1000999" },
    });
    const contentRange = range.headers.get("content-range");
    const body = Buffer.from(await range.arrayBuffer());
    check(
      "stream Range → 206 + 1000 byte + Content-Range",
      range.status === 206 && body.length === 1000 && Boolean(contentRange?.startsWith("bytes 1000000-")),
      `status=${range.status} bytes=${body.length} range=${contentRange}`,
    );

    const beyond = await fetch(`${base}/api/tracks/${first.id}/stream`, {
      headers: { Range: "bytes=999999999-" },
    });
    check("stream Range di luar file → 416", beyond.status === 416, `status=${beyond.status}`);

    const cover = await fetch(`${base}/api/tracks/${first.id}/cover`);
    const coverBytes = (await cover.arrayBuffer()).byteLength;
    check(
      "cover endpoint → image/jpeg",
      cover.status === 200 && (cover.headers.get("content-type") ?? "").includes("image/jpeg") && coverBytes > 5000,
      `bytes=${coverBytes}`,
    );
  }

  const search = await json(`/api/tracks?q=${encodeURIComponent("queen")}`);
  check(
    "search FTS5 (q=queen) menemukan hasil",
    search.status === 200 && Number(search.body?.total ?? 0) >= 1,
    `total=${search.body?.total}`,
  );

  const stats = await json("/api/stats");
  check(
    "stats melaporkan 3 track + disk terpakai",
    stats.body?.tracks === 3 && stats.body?.diskUsedBytes > 0,
    `tracks=${stats.body?.tracks} used=${stats.body?.diskUsedBytes} quota%=${stats.body?.quotaPercent}`,
  );

  await new Promise<void>((resolve) => server.close(() => resolve()));

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("P1 E2E ERROR:", error);
  process.exitCode = 1;
});
