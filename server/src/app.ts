import express from "express";
import fs from "node:fs";
import path from "node:path";
import type { NextFunction, Request, Response } from "express";
import { config } from "./config.js";
import { ApiError, notFound } from "./lib/errors.js";
import { logEvent } from "./lib/log.js";
import { authRouter } from "./routes/auth.js";
import { artistsRouter } from "./routes/artists.js";
import { groupsRouter } from "./routes/groups.js";
import { healthRouter } from "./routes/health.js";
import { historyRouter } from "./routes/history.js";
import { maintenanceRouter } from "./routes/maintenance.js";
import { statsRouter } from "./routes/stats.js";
import { ingestRouter } from "./routes/ingest.js";
import { jobsRouter } from "./routes/jobs.js";
import { tracksRouter } from "./routes/tracks.js";

function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) {
    res.end();
    return;
  }
  if (error instanceof ApiError) {
    res.status(error.status).json({ error: error.message, code: error.code });
    return;
  }
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof SyntaxError) {
    res.status(400).json({ error: "Body JSON tidak valid.", code: "INVALID_JSON" });
    return;
  }
  logEvent("http.error", {
    method: req.method,
    path: req.originalUrl,
    message,
    stack: error instanceof Error ? error.stack?.split("\n").slice(0, 4).join(" | ") : undefined,
  });
  res.status(500).json({ error: "Terjadi kesalahan di server.", code: "INTERNAL" });
}

export function createApp(): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", "loopback");

  app.use(express.json({ limit: "256kb" }));

  app.use((req: Request, res: Response, next: NextFunction) => {
    const started = Date.now();
    res.on("finish", () => {
      if (req.path === "/api/health") return;
      logEvent("http", {
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        ms: Date.now() - started,
      });
    });
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });

  app.use("/api/health", healthRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/stats", statsRouter);
  app.use("/api/ingest", ingestRouter);
  app.use("/api/jobs", jobsRouter);
  app.use("/api/tracks", tracksRouter);
  app.use("/api/artists", artistsRouter);
  app.use("/api/groups", groupsRouter);
  app.use("/api/history", historyRouter);
  app.use("/api/maintenance", maintenanceRouter);

  app.use("/api", (_req, _res, next) => {
    next(notFound("Endpoint API tidak ditemukan."));
  });

  const indexHtml = path.join(config.clientDist, "index.html");
  if (fs.existsSync(indexHtml)) {
    app.get("/favicon.ico", (_req, res) => res.status(204).end());
    app.use(express.static(config.clientDist, { index: false, maxAge: "1h" }));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== "GET" && req.method !== "HEAD") {
        next();
        return;
      }
      if (!req.accepts("html")) {
        next();
        return;
      }
      res.sendFile(indexHtml);
    });
  } else {
    app.get("/", (_req, res) => {
      res
        .type("text/plain")
        .send("Playfy API siap. Client belum di-build — jalankan `npm run build`.");
    });
  }

  app.use(errorHandler);
  return app;
}
