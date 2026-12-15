import { createApp } from "./app.js";
import { config, assertSecrets, ensureDirs } from "./config.js";
import { migrate } from "./db/migrate.js";
import { db, dbPing } from "./db/index.js";
import { logEvent } from "./lib/log.js";
import { cleanupTmpOnBoot, markInterruptedOnBoot } from "./services/jobs.js";
import { reconcileMissing } from "./services/library.js";

ensureDirs();

const problems = assertSecrets();
if (problems.length > 0) {
  for (const problem of problems) {
    // eslint-disable-next-line no-console
    console.error(`[playfy] config error: ${problem}`);
  }
  // eslint-disable-next-line no-console
  console.error("[playfy] jalankan `npm run init:env` lalu sesuaikan .env");
  process.exit(1);
}

const migration = migrate();
const pruned = db.prepare("DELETE FROM sessions WHERE exp < ?").run(Date.now());
const interrupted = markInterruptedOnBoot();
const tmpRemoved = await cleanupTmpOnBoot();
const missing = await reconcileMissing();
logEvent("server.boot", {
  port: config.port,
  host: config.host,
  db: config.dbPath,
  migrationsApplied: migration.applied,
  migrationsTotal: migration.total,
  expiredSessionsPruned: Number(pruned.changes ?? 0),
  jobsInterrupted: interrupted,
  tmpDirsRemoved: tmpRemoved,
  tracksMissing: missing,
  audioBitrate: config.audioBitrate,
  quotaGb: config.quotaGb,
  requireAuthForRead: config.requireAuthForRead,
  dbOk: dbPing(),
});

const app = createApp();
const server = app.listen(config.port, config.host, () => {
  logEvent("server.listen", {
    url: `http://${config.host}:${config.port}`,
    client: config.clientDist,
  });
  // eslint-disable-next-line no-console
  console.log(`\n  Playfy siap di http://localhost:${config.port}\n`);
});

function shutdown(signal: string): void {
  logEvent("server.shutdown", { signal });
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => {
  logEvent("server.unhandledRejection", {
    message: reason instanceof Error ? reason.message : String(reason),
  });
});
