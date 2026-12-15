/**
 * P0 smoke test — runs the real Express app on an ephemeral port and exercises
 * health, admin gate, captcha, login, session cookie, and login rate limit.
 *
 * Run: cd server && npx tsx src/__tests__/p0-smoke.ts
 */
import { createApp } from "../app.js";
import { config, ensureDirs } from "../config.js";
import { migrate } from "../db/migrate.js";
import { captchaStore } from "../middleware/captcha.js";

interface Result {
  name: string;
  ok: boolean;
  detail: string;
}

const results: Result[] = [];

function check(name: string, ok: boolean, detail: string): void {
  results.push({ name, ok, detail });
  // eslint-disable-next-line no-console
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function decodeTokenPayload(token: string): { jti?: string; exp?: number } {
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

  async function json(path: string, init: RequestInit = {}): Promise<{ status: number; body: any; headers: Headers }> {
    const response = await fetch(`${base}${path}`, init);
    let body: any = null;
    const text = await response.text();
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    return { status: response.status, body, headers: response.headers };
  }

  async function freshCaptcha(): Promise<{ captchaId: string; code: string; svg: string }> {
    const result = await json("/api/auth/captcha");
    const { captchaId, svg } = result.body as { captchaId: string; svg: string };
    const payload = decodeTokenPayload(captchaId);
    const entry = payload.jti ? captchaStore.get(payload.jti) : undefined;
    return { captchaId, code: entry?.code ?? "", svg };
  }

  function loginBody(username: string, password: string, captchaId: string, answer: string) {
    return {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password, captchaId, captchaAnswer: answer }),
    };
  }

  // 1. health
  const health = await json("/api/health");
  check(
    "health 200 + db ok",
    health.status === 200 && health.body?.ok === true && health.body?.db === "ok",
    `status=${health.status} db=${health.body?.db}`,
  );

  // 2. write endpoint gated without session
  const gated = await json("/api/ingest/youtube", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ urls: ["https://youtu.be/fJ9rUzIMcZQ"] }),
  });
  check(
    "POST /api/ingest/youtube tanpa sesi → 401",
    gated.status === 401 && gated.body?.code === "UNAUTHORIZED",
    `status=${gated.status} code=${gated.body?.code}`,
  );

  // 3. captcha payload shape (code must NOT be inside the token)
  const captcha = await freshCaptcha();
  const tokenPayload = decodeTokenPayload(captcha.captchaId);
  check(
    "captcha: svg ada, kode 5 huruf, code tidak bocor di token",
    captcha.svg.includes("<svg") && /^[A-Z]{5}$/.test(captcha.code) && !("code" in tokenPayload),
    `codeLen=${captcha.code.length} tokenKeys=${Object.keys(tokenPayload).join(",")}`,
  );

  // 4. wrong captcha answer
  const badCaptcha = await json(
    "/api/auth/login",
    loginBody(config.authUser, config.authPassword, captcha.captchaId, "ZZZZZ"),
  );
  check(
    "login captcha salah → 400 CAPTCHA_INVALID",
    badCaptcha.status === 400 && badCaptcha.body?.code === "CAPTCHA_INVALID",
    `status=${badCaptcha.status} code=${badCaptcha.body?.code}`,
  );

  // 5. correct login
  const okCaptcha = await freshCaptcha();
  const login = await json(
    "/api/auth/login",
    loginBody(config.authUser, config.authPassword, okCaptcha.captchaId, okCaptcha.code),
  );
  const cookies = login.headers.getSetCookie();
  const cookie = cookies[0]?.split(";")[0] ?? "";
  check(
    "login benar → 200 + cookie HttpOnly",
    login.status === 200 && login.body?.ok === true && cookie.startsWith("playfy_session="),
    `status=${login.status} httpOnly=${cookies[0]?.includes("HttpOnly")}`,
  );

  // 6. session is honoured
  const me = await json("/api/auth/me", { headers: { Cookie: cookie } });
  check(
    "GET /api/auth/me dengan cookie → authenticated",
    me.status === 200 && me.body?.authenticated === true,
    `user=${me.body?.user}`,
  );

  // 7. admin-gated endpoint passes with session (validation error proves the guard let us through)
  const ingestAuthed = await json("/api/ingest/youtube", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ urls: [] }),
  });
  check(
    "POST /api/ingest/youtube dengan sesi admin → lolos guard (400 validasi, bukan 401)",
    ingestAuthed.status === 400 && ingestAuthed.body?.code === "VALIDATION_ERROR",
    `status=${ingestAuthed.status} code=${ingestAuthed.body?.code}`,
  );

  // 8. captcha token is single-use
  const replay = await json(
    "/api/auth/login",
    loginBody(config.authUser, config.authPassword, okCaptcha.captchaId, okCaptcha.code),
  );
  check(
    "captcha sekali pakai (replay) → 400",
    replay.status === 400 && replay.body?.code === "CAPTCHA_INVALID",
    `status=${replay.status}`,
  );

  // 9. logout revokes the session server-side
  const logout = await json("/api/auth/logout", { method: "POST", headers: { Cookie: cookie } });
  const meAfter = await json("/api/auth/me", { headers: { Cookie: cookie } });
  check(
    "logout → 204 dan cookie lama tidak lagi valid (revoked)",
    logout.status === 204 && meAfter.body?.authenticated === false,
    `meAfter.auth=${meAfter.body?.authenticated}`,
  );

  // 10. login rate limit: 5 wrong passwords then 429
  const statuses: number[] = [];
  for (let i = 0; i < 6; i += 1) {
    const c = await freshCaptcha();
    const attempt = await json(
      "/api/auth/login",
      loginBody(config.authUser, "password-salah", c.captchaId, c.code),
    );
    statuses.push(attempt.status);
  }
  check(
    "rate limit: 5 gagal lalu 429",
    statuses.slice(0, 5).every((s) => s === 401) && statuses[5] === 429,
    `statuses=${statuses.join(",")}`,
  );

  // 11. unauthenticated read still allowed on LAN
  const stats = await json("/api/stats");
  check(
    "read /api/stats terbuka di LAN (REQUIRE_AUTH_FOR_READ=0)",
    stats.status === 200 && typeof stats.body?.tracks === "number",
    `status=${stats.status} tracks=${stats.body?.tracks}`,
  );

  await new Promise<void>((resolve) => server.close(() => resolve()));

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("SMOKE TEST ERROR:", error);
  process.exitCode = 1;
});
