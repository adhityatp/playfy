/**
 * API feature test (P2–P4): artists, groups, history, favorite.
 *
 * Runs the real Express app on an ephemeral port against the real SQLite DB,
 * but only touches rows it creates itself (2 fake tracks + 1 group) and deletes
 * them again at the end.
 *
 * Run: cd server && npx tsx src/__tests__/api-features.ts
 */
import { createApp } from "../app.js";
import { config, ensureDirs, dirs } from "../config.js";
import { db } from "../db/index.js";
import { migrate } from "../db/migrate.js";
import { captchaStore } from "../middleware/captcha.js";
import fs from "node:fs";
import path from "node:path";

interface Result {
  name: string;
  ok: boolean;
  detail: string;
}

const results: Result[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  results.push({ name, ok, detail });
  // eslint-disable-next-line no-console
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function decodeTokenPayload(token: string): { jti?: string; exp?: number } {
  return JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8"));
}

const STAMP = Date.now().toString(36);
const TRACK_A = `Ta${STAMP}aaaaaaaa`;
const TRACK_B = `Tb${STAMP}bbbbbbbb`;

function insertFakeTrack(id: string, title: string, artist: string, key: string): void {
  const now = Date.now();
  const file = `${id}.mp3`;
  db.prepare(
    `INSERT INTO tracks (id, youtube_id, title, artist, artist_key, album, year,
       duration_ms, bitrate_kbps, size_bytes, file_path, cover_path, peaks_path,
       source_kind, source_url, favorite, play_count, last_played_at, status, added_at, updated_at)
     VALUES (?, NULL, ?, ?, ?, NULL, 2026, 60000, 320, 1024, ?, NULL, NULL, 'youtube', NULL, 0, 0, NULL, 'ready', ?, ?)`,
  ).run(id, title, artist, key, file, now, now);
  fs.writeFileSync(path.join(dirs.audio, file), "fake");
}

function cleanup(): void {
  for (const id of [TRACK_A, TRACK_B]) {
    const row = db.prepare("SELECT file_path FROM tracks WHERE id = ?").get(id) as
      | { file_path: string }
      | undefined;
    if (row) {
      try {
        fs.unlinkSync(path.join(dirs.audio, row.file_path));
      } catch {
        // already gone
      }
    }
    db.prepare("DELETE FROM tracks WHERE id = ?").run(id);
  }
  db.prepare("DELETE FROM groups WHERE name LIKE ?").run(`Test Grup ${STAMP}%`);
  db.prepare("DELETE FROM groups WHERE name LIKE ?").run(`Test Grup Renamed ${STAMP}%`);
}

async function main(): Promise<void> {
  ensureDirs();
  migrate();
  cleanup();
  insertFakeTrack(TRACK_A, "Test Song A", "Test Artist A", "test-artist-a");
  insertFakeTrack(TRACK_B, "Test Song B", "Test Artist B", "test-artist-b");

  const app = createApp();
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const base = `http://127.0.0.1:${port}`;

  async function json(
    apiPath: string,
    init: RequestInit = {},
  ): Promise<{ status: number; body: any; headers: Headers }> {
    const response = await fetch(`${base}${apiPath}`, init);
    const text = await response.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    return { status: response.status, body, headers: response.headers };
  }

  // --- login (same flow the admin UI uses) ---
  const captchaRes = await json("/api/auth/captcha");
  const { captchaId } = captchaRes.body as { captchaId: string };
  const payload = decodeTokenPayload(captchaId);
  const code = payload.jti ? captchaStore.get(payload.jti)?.code : "";
  const login = await json("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: config.authUser,
      password: config.authPassword,
      captchaId,
      captchaAnswer: code ?? "",
    }),
  });
  const cookie = login.headers.getSetCookie()[0]?.split(";")[0] ?? "";
  check("login admin", login.status === 200 && cookie.startsWith("playfy_session="), `status=${login.status}`);

  const auth = { Cookie: cookie, "Content-Type": "application/json" };

  // --- artists ---
  const artists = await json("/api/artists");
  const artistItems = (artists.body?.items ?? []) as Array<{ key: string; trackCount: number }>;
  const artistA = artistItems.find((item) => item.key === "test-artist-a");
  check(
    "GET /api/artists agregasi artist_key",
    artists.status === 200 && Boolean(artistA) && artistA?.trackCount === 1,
    `artists=${artistItems.length} testA=${artistA?.trackCount} likes`,
  );

  const artistDetail = await json("/api/artists/test-artist-a");
  check(
    "GET /api/artists/:key + tracks",
    artistDetail.status === 200 && artistDetail.body?.tracks?.length === 1,
    `tracks=${artistDetail.body?.tracks?.length}`,
  );

  // --- groups ---
  const created = await json("/api/groups", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ name: `Test Grup ${STAMP}`, description: "api test" }),
  });
  const groupId = created.body?.id as string;
  check("POST /api/groups → 201", created.status === 201 && Boolean(groupId), `id=${groupId}`);

  const added = await json(`/api/groups/${groupId}/tracks`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ trackIds: [TRACK_A, TRACK_B, TRACK_A] }),
  });
  check(
    "POST /api/groups/:id/tracks idempoten",
    added.status === 200 && added.body?.added === 2 && added.body?.skipped === 1,
    `added=${added.body?.added} skipped=${added.body?.skipped}`,
  );

  const groupGet = await json(`/api/groups/${groupId}`);
  const order = (groupGet.body?.tracks ?? []).map((track: { id: string }) => track.id) as string[];
  check(
    "GET /api/groups/:id urut position",
    groupGet.status === 200 && order.length === 2 && order[0] === TRACK_A,
    `order=${order.join(",")}`,
  );

  const reordered = await json(`/api/groups/${groupId}/order`, {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ trackIds: [TRACK_B, TRACK_A] }),
  });
  const afterOrder = await json(`/api/groups/${groupId}`);
  const orderAfter = (afterOrder.body?.tracks ?? []).map((track: { id: string }) => track.id) as string[];
  check(
    "PATCH /api/groups/:id/order menulis ulang posisi",
    reordered.status === 200 && orderAfter[0] === TRACK_B,
    `order=${orderAfter.join(",")}`,
  );

  const renamed = await json(`/api/groups/${groupId}`, {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ name: `Test Grup Renamed ${STAMP}` }),
  });
  check("PATCH /api/groups/:id rename", renamed.status === 200 && renamed.body?.name.includes("Renamed"), `name=${renamed.body?.name}`);

  const removed = await json(`/api/groups/${groupId}/tracks/${TRACK_A}`, {
    method: "DELETE",
    headers: auth,
  });
  const afterRemove = await json(`/api/groups/${groupId}`);
  check(
    "DELETE /api/groups/:id/tracks/:trackId",
    removed.status === 204 && afterRemove.body?.tracks?.length === 1,
    `left=${afterRemove.body?.tracks?.length}`,
  );

  // --- favorite ---
  const fav = await json(`/api/tracks/${TRACK_B}/favorite`, {
    method: "PUT",
    headers: auth,
    body: JSON.stringify({ favorite: true }),
  });
  const favList = await json("/api/tracks?favorite=1&limit=200");
  const favIds = (favList.body?.items ?? []).map((track: { id: string }) => track.id) as string[];
  check(
    "PUT /api/tracks/:id/favorite + filter favorit",
    fav.status === 200 && fav.body?.favorite === true && favIds.includes(TRACK_B),
    `favorites=${favIds.length}`,
  );

  // --- artist rename + merge ---
  const rename = await json("/api/artists/test-artist-a", {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ name: "Test Artist A2" }),
  });
  const renamedArtist = await json("/api/tracks?artist=test-artist-a2");
  check(
    "PATCH /api/artists/:key rename",
    rename.status === 200 && rename.body?.updatedTracks === 1 && renamedArtist.body?.total === 1,
    `updated=${rename.body?.updatedTracks} key=${rename.body?.artistKey}`,
  );

  const merge = await json("/api/artists/test-artist-a2", {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ mergeInto: "test-artist-b" }),
  });
  const merged = await json("/api/artists/test-artist-b");
  check(
    "PATCH /api/artists/:key merge",
    merge.status === 200 && merge.body?.updatedTracks === 1 && merged.body?.trackCount === 2,
    `updated=${merge.body?.updatedTracks} target=${merged.body?.trackCount}`,
  );

  await json(`/api/artists/test-artist-b`, {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ name: "Test Artist B" }),
  });

  // --- history ---
  const played = await json("/api/history", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ trackId: TRACK_B, msPlayed: 42000, context: "api-test" }),
  });
  const recent = await json("/api/history?recent=1&limit=5");
  const recentIds = (recent.body?.items ?? []).map((track: { id: string }) => track.id) as string[];
  const historyList = await json("/api/history?limit=5");
  check(
    "POST + GET /api/history (plays, play_count, last_played_at)",
    played.status === 204 && recentIds.includes(TRACK_B) && historyList.body?.items?.length > 0,
    `recent=${recentIds.length} history=${historyList.body?.items?.length}`,
  );

  // --- no-session guard on writes ---
  const gated = await json("/api/groups", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "should fail" }),
  });
  check("POST /api/groups tanpa sesi → 401", gated.status === 401, `status=${gated.status}`);

  // --- sort order (asc/desc) dipakai datatable admin ---
  const sortedAsc = await json("/api/tracks?sort=title&order=asc&limit=200");
  const ascIds = (sortedAsc.body?.items ?? []).map((track: { id: string }) => track.id) as string[];
  const ascOk = ascIds.indexOf(TRACK_A) < ascIds.indexOf(TRACK_B) && ascIds.includes(TRACK_A);
  const sortedDesc = await json("/api/tracks?sort=title&order=desc&limit=200");
  const descIds = (sortedDesc.body?.items ?? []).map((track: { id: string }) => track.id) as string[];
  const descOk = descIds.indexOf(TRACK_B) < descIds.indexOf(TRACK_A) && descIds.includes(TRACK_A);
  check("GET /api/tracks?sort=title&order=asc|desc", ascOk && descOk, `asc=${ascOk} desc=${descOk}`);

  // --- delete track + file (yang dipakai tombol Hapus di admin) ---
  const fileA = path.join(dirs.audio, `${TRACK_A}.mp3`);
  const deleteRes = await json(`/api/tracks/${TRACK_A}`, { method: "DELETE", headers: auth });
  const rowGone = !db.prepare("SELECT id FROM tracks WHERE id = ?").get(TRACK_A);
  const fileGone = !fs.existsSync(fileA);
  check(
    "DELETE /api/tracks/:id menghapus row + file MP3",
    deleteRes.status === 204 && rowGone && fileGone,
    `status=${deleteRes.status} rowGone=${rowGone} fileGone=${fileGone}`,
  );

  // --- cleanup ---
  await json(`/api/groups/${groupId}`, { method: "DELETE", headers: auth });
  cleanup();
  server.close();

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  cleanup();
  console.error("API TEST ERROR:", error);
  process.exitCode = 1;
});
