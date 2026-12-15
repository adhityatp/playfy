import fs from "node:fs/promises";
import path from "node:path";
import { dirs } from "../config.js";
import { db } from "../db/index.js";
import { reconcileMissing } from "./library.js";
import type { MaintenanceResult } from "../../../shared/types.js";

/**
 * Reconcile = two directions:
 *  1. DB rows whose MP3 disappeared → status='missing'
 *  2. Files on disk that no row references → moved to storage/tmp/orphans
 */
export async function reconcile(): Promise<MaintenanceResult> {
  const missing = await reconcileMissing();

  const referenced = new Set(
    (db.prepare("SELECT file_path FROM tracks").all() as Array<{ file_path: string }>).map(
      (row) => row.file_path,
    ),
  );

  let files: string[] = [];
  try {
    files = await fs.readdir(dirs.audio);
  } catch {
    files = [];
  }

  await fs.mkdir(dirs.orphans, { recursive: true });
  let orphans = 0;
  let freedBytes = 0;
  for (const file of files) {
    if (file.startsWith(".")) continue;
    if (referenced.has(file)) continue;
    const from = path.join(dirs.audio, file);
    try {
      const stat = await fs.stat(from);
      if (!stat.isFile()) continue;
      const target = path.join(dirs.orphans, `${Date.now()}-${file}`);
      await fs.rename(from, target);
      orphans += 1;
      freedBytes += stat.size;
    } catch {
      // raced with another request; skip
    }
  }

  return { missing, orphans, freedBytes };
}
