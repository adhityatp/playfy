import { LOGIN_MAX_FAILS, LOGIN_WINDOW_MS } from "../../../shared/constants.js";

interface Entry {
  fails: number;
  windowStart: number;
  blockedUntil: number;
}

const attempts = new Map<string, Entry>();

function entryFor(key: string): Entry {
  const now = Date.now();
  let entry = attempts.get(key);
  if (!entry) {
    entry = { fails: 0, windowStart: now, blockedUntil: 0 };
    attempts.set(key, entry);
  }
  if (entry.blockedUntil && entry.blockedUntil < now) {
    entry.blockedUntil = 0;
    entry.fails = 0;
    entry.windowStart = now;
  }
  if (!entry.blockedUntil && now - entry.windowStart > LOGIN_WINDOW_MS) {
    entry.fails = 0;
    entry.windowStart = now;
  }
  return entry;
}

export function loginLimitStatus(key: string): { limited: boolean; retryAfterSec: number } {
  const entry = entryFor(key);
  const now = Date.now();
  if (entry.blockedUntil > now) {
    return { limited: true, retryAfterSec: Math.ceil((entry.blockedUntil - now) / 1000) };
  }
  return { limited: false, retryAfterSec: 0 };
}

export function loginLimitFail(key: string): { failsLeft: number } {
  const entry = entryFor(key);
  entry.fails += 1;
  if (entry.fails >= LOGIN_MAX_FAILS) {
    entry.blockedUntil = Date.now() + LOGIN_WINDOW_MS;
  }
  return { failsLeft: Math.max(0, LOGIN_MAX_FAILS - entry.fails) };
}

export function loginLimitReset(key: string): void {
  attempts.delete(key);
}

/** Prune stale entries so the map cannot grow forever. */
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of attempts) {
    const expired =
      (entry.blockedUntil === 0 && now - entry.windowStart > LOGIN_WINDOW_MS) ||
      (entry.blockedUntil !== 0 && entry.blockedUntil < now - LOGIN_WINDOW_MS);
    if (expired) attempts.delete(key);
  }
}, 60_000).unref();
