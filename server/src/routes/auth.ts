import { Router } from "express";
import type { Request } from "express";
import { config } from "../config.js";
import { scryptHash, verifyScrypt, safeEqual } from "../lib/crypto.js";
import { badRequest, tooMany, unauthorized } from "../lib/errors.js";
import { logEvent } from "../lib/log.js";
import { loginSchema } from "../lib/validate.js";
import {
  clearSessionCookie,
  destroySession,
  readSession,
  setSessionCookie,
} from "../middleware/auth.js";
import { createCaptcha, verifyCaptcha } from "../middleware/captcha.js";
import { loginLimitFail, loginLimitReset, loginLimitStatus } from "../middleware/rateLimit.js";

export const authRouter: Router = Router();

function clientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

function passwordMatches(password: string): boolean {
  if (config.authPasswordHash) {
    return verifyScrypt(password, config.authPasswordHash);
  }
  if (!config.authPassword) return false;
  return safeEqual(password, config.authPassword);
}

authRouter.get("/captcha", (_req, res, next) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    res.json(createCaptcha());
  } catch (error) {
    next(error);
  }
});

authRouter.post("/login", (req, res, next) => {
  try {
    const ip = clientIp(req);
    const limit = loginLimitStatus(ip);
    if (limit.limited) {
      res.setHeader("Retry-After", String(limit.retryAfterSec));
      throw tooMany(
        `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil(limit.retryAfterSec / 60)} menit.`,
      );
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest("Data login tidak lengkap.", "VALIDATION_ERROR");
    }
    const { username, password, captchaId, captchaAnswer } = parsed.data;

    if (!verifyCaptcha(captchaId, captchaAnswer)) {
      throw badRequest("Kode captcha salah atau kedaluwarsa. Muat kode baru.", "CAPTCHA_INVALID");
    }

    const userOk = safeEqual(username.trim(), config.authUser);
    const passOk = passwordMatches(password);

    if (!userOk || !passOk) {
      const { failsLeft } = loginLimitFail(ip);
      logEvent("auth.login.failed", { ip, username, failsLeft });
      throw unauthorized(
        failsLeft > 0
          ? `Username atau password salah. Sisa ${failsLeft} percobaan.`
          : "Terlalu banyak percobaan. Tunggu 15 menit.",
        "INVALID_CREDENTIALS",
      );
    }

    loginLimitReset(ip);
    const { exp } = setSessionCookie(res, config.authUser);
    logEvent("auth.login.ok", { ip, user: config.authUser });
    res.json({ ok: true, user: config.authUser, expiresAt: exp });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/logout", (req, res) => {
  destroySession(req);
  clearSessionCookie(res);
  res.status(204).end();
});

authRouter.get("/me", (req, res) => {
  const session = readSession(req);
  res.json({
    authenticated: Boolean(session),
    user: session?.user ?? null,
    expiresAt: session?.exp ?? null,
  });
});

/** Utility used by scripts/tests only: never mounted in production flow. */
export function hashForEnv(password: string): string {
  return scryptHash(password);
}
