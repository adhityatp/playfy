import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "./index.js";
import { logEvent } from "../lib/log.js";

const here = path.dirname(fileURLToPath(import.meta.url));

function migrationsDir(): string {
  const candidates = [
    path.join(here, "migrations"),
    path.join(here, "db/migrations"),
    path.resolve(here, "../../src/db/migrations"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Folder migrations tidak ditemukan (dicari di: ${candidates.join(", ")})`);
}

export function migrate(): { applied: string[]; total: number } {
  const dir = migrationsDir();
  db.exec(
    "CREATE TABLE IF NOT EXISTS _migrations (version TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)",
  );

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const appliedRows = db.prepare("SELECT version FROM _migrations").all() as Array<{
    version: string;
  }>;
  const appliedSet = new Set(appliedRows.map((row) => row.version));
  const applied: string[] = [];

  for (const file of files) {
    if (appliedSet.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(sql);
      db.prepare("INSERT INTO _migrations (version, applied_at) VALUES (?, ?)").run(
        file,
        Date.now(),
      );
      db.exec("COMMIT");
      applied.push(file);
      logEvent("db.migrate.applied", { file });
    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // ignore
      }
      logEvent("db.migrate.failed", { file, message: (error as Error).message });
      throw error;
    }
  }

  return { applied, total: files.length };
}
