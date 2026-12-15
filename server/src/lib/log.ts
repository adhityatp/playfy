import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";

const MAX_LOG_BYTES = 5 * 1024 * 1024;
let logFile: string | null = null;

function ensureLogFile(): string | null {
  try {
    fs.mkdirSync(config.logDir, { recursive: true });
    logFile = path.join(config.logDir, "app.log");
    return logFile;
  } catch {
    return null;
  }
}

function write(line: string): void {
  const file = logFile ?? ensureLogFile();
  if (!file) return;
  try {
    const size = fs.existsSync(file) ? fs.statSync(file).size : 0;
    if (size > MAX_LOG_BYTES) fs.renameSync(file, `${file}.1`);
    fs.appendFileSync(file, line + "\n");
  } catch {
    // logging must never break a request
  }
}

export function logEvent(event: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ ts: new Date().toISOString(), event, ...fields });
  // eslint-disable-next-line no-console
  console.log(line);
  write(line);
}
