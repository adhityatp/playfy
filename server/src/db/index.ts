import { DatabaseSync } from "../lib/sqlite.js";
import { config } from "../config.js";
import { logEvent } from "../lib/log.js";

/**
 * Built-in node:sqlite (no native module build needed inside the unprivileged LXC).
 * Synchronous like better-sqlite3; single writer, WAL enabled.
 */
export const db = new DatabaseSync(config.dbPath, { enableForeignKeyConstraints: true });

db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA synchronous = NORMAL");
db.exec("PRAGMA busy_timeout = 5000");
db.exec("PRAGMA wal_autocheckpoint = 1000");

try {
  db.exec("SELECT 1");
} catch (error) {
  logEvent("db.open.error", { message: (error as Error).message });
  throw error;
}

export function dbPing(): boolean {
  try {
    db.prepare("SELECT 1 AS ok").get();
    return true;
  } catch {
    return false;
  }
}

export function nowMs(): number {
  return Date.now();
}

/** node:sqlite has no transaction helper; wrap manually. */
export function withTransaction<T>(fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore rollback failure
    }
    throw error;
  }
}
