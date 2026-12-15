import type { NextFunction, Request, Response } from "express";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { randomId } from "../lib/ids.js";
import { signPayload, verifyPayload } from "../lib/crypto.js";
import { unauthorized } from "../lib/errors.js";
import { SESSION_MAX_AGE_SEC } from "../../../shared/constants.js";

export const SESSION_COOKIE = "playfy_session";

export interface Session {
  user: string;
  exp: number;
  jti: string;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

export function readSession(req: Request): Session | null {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  const payload = verifyPayload<{ user?: unknown; exp?: unknown; jti?: unknown }>(
    token,
    config.sessionSecret,
  );
  if (!payload) return null;
  if (
    typeof payload.user !== "string" ||
    typeof payload.exp !== "number" ||
    typeof payload.jti !== "string"
  ) {
    return null;
  }
  if (payload.exp < Date.now()) return null;

  const row = db
    .prepare("SELECT user, exp FROM sessions WHERE jti = ?")
    .get(payload.jti) as { user: string; exp: number } | undefined;
  if (!row) return null;
  if (row.exp < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE jti = ?").run(payload.jti);
    return null;
  }
  return { user: row.user, exp: row.exp, jti: payload.jti };
}

export function setSessionCookie(res: Response, user: string): { exp: number; jti: string } {
  const exp = Date.now() + SESSION_MAX_AGE_SEC * 1000;
  const jti = randomId(16);
  db.prepare("INSERT INTO sessions (jti, user, exp, created_at) VALUES (?, ?, ?, ?)").run(
    jti,
    user,
    exp,
    Date.now(),
  );
  const token = signPayload({ user, exp, jti }, config.sessionSecret);
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC * 1000,
    secure: false, // LAN HTTP; set true behind a TLS tunnel
  });
  return { exp, jti };
}

/** Revokes the session server-side (logout is not just a cookie wipe). */
export function destroySession(req: Request): void {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  const payload = verifyPayload<{ jti?: unknown }>(token, config.sessionSecret);
  if (payload && typeof payload.jti === "string") {
    db.prepare("DELETE FROM sessions WHERE jti = ?").run(payload.jti);
  }
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

/** Write endpoints: session required. */
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  const session = readSession(req);
  if (!session) {
    next(unauthorized());
    return;
  }
  next();
}

/** Read endpoints: open on LAN unless REQUIRE_AUTH_FOR_READ=1. */
export function readGate(req: Request, _res: Response, next: NextFunction): void {
  if (!config.requireAuthForRead) return next();
  const session = readSession(req);
  if (!session) {
    next(unauthorized());
    return;
  }
  next();
}
