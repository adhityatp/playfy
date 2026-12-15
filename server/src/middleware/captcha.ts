import { config } from "../config.js";
import { captchaCode, randomId } from "../lib/ids.js";
import { safeEqual, signPayload, verifyPayload } from "../lib/crypto.js";

interface CaptchaEntry {
  code: string;
  exp: number;
  used: boolean;
}

/** Codes live server-side only; the signed token just references a jti. */
export const captchaStore = new Map<string, CaptchaEntry>();

function prune(): void {
  const now = Date.now();
  for (const [jti, entry] of captchaStore) {
    if (entry.exp < now) captchaStore.delete(jti);
  }
}

/** 5x8 pixel font; I and O removed because they collide with 1/0 visually. */
const PIXEL_FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001", "00000"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110", "00000"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111", "00000"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110", "00000"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111", "00000"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000", "00000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01110", "00000"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001", "00000"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100", "00000"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001", "00000"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111", "00000"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001", "00000"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001", "00000"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000", "00000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101", "00000"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001", "00000"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110", "00000"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100", "00000"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110", "00000"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100", "00000"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001", "00000"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001", "00000"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100", "00000"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111", "00000"],
};

function renderSvg(code: string): string {
  const width = 176;
  const height = 60;
  const scale = 3;
  const colors = ["#e8f0ff", "#cfe3ff", "#d7ffe9", "#ffe1c9", "#f2d5ff"];
  const shapes: string[] = [];

  code.split("").forEach((letter, index) => {
    const glyph = PIXEL_FONT[letter];
    if (!glyph) return;
    const color = colors[Math.floor(Math.random() * colors.length)];
    const ox = 14 + index * 31 + Math.round((Math.random() - 0.5) * 4);
    const oy = 18 + Math.round((Math.random() - 0.5) * 6);
    const angle = Math.round((Math.random() - 0.5) * 26);
    const cx = ox + 7.5;
    const cy = oy + 12;
    shapes.push(`<g transform="rotate(${angle} ${cx} ${cy})" fill="${color}">`);
    glyph.forEach((row, ry) => {
      row.split("").forEach((cell, rx) => {
        if (cell !== "1") return;
        shapes.push(
          `<rect x="${ox + rx * scale}" y="${oy + ry * scale}" width="${scale}" height="${scale}"/>`,
        );
      });
    });
    shapes.push("</g>");
  });

  const noiseLines = Array.from({ length: 4 })
    .map(() => {
      const x1 = Math.round(Math.random() * width);
      const y1 = Math.round(Math.random() * height);
      const x2 = Math.round(Math.random() * width);
      const y2 = Math.round(Math.random() * height);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#4f6b8f" stroke-opacity="0.45" stroke-width="1"/>`;
    })
    .join("");

  const noiseDots = Array.from({ length: 24 })
    .map(() => {
      const cx = Math.round(Math.random() * width);
      const cy = Math.round(Math.random() * height);
      return `<circle cx="${cx}" cy="${cy}" r="1" fill="#6f88a8" fill-opacity="0.5"/>`;
    })
    .join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Kode captcha">`,
    `<rect width="${width}" height="${height}" rx="10" fill="#101827"/>`,
    noiseLines,
    noiseDots,
    shapes.join(""),
    `</svg>`,
  ].join("");
}

export function createCaptcha(): { captchaId: string; svg: string; expiresInSec: number } {
  prune();
  const jti = randomId(16);
  const code = captchaCode(5);
  const exp = Date.now() + config.captchaTtlSec * 1000;
  captchaStore.set(jti, { code, exp, used: false });
  const captchaId = signPayload({ jti, exp }, config.captchaSecret);
  return { captchaId, svg: renderSvg(code), expiresInSec: config.captchaTtlSec };
}

export function verifyCaptcha(captchaId: string, answer: string): boolean {
  prune();
  const payload = verifyPayload<{ jti?: unknown; exp?: unknown }>(
    captchaId,
    config.captchaSecret,
  );
  if (!payload || typeof payload.jti !== "string" || typeof payload.exp !== "number") {
    return false;
  }
  const entry = captchaStore.get(payload.jti);
  if (!entry || entry.used) return false;
  if (Date.now() > entry.exp) {
    captchaStore.delete(payload.jti);
    return false;
  }
  const ok = safeEqual(entry.code.toUpperCase(), answer.trim().toUpperCase());
  if (ok) entry.used = true;
  return ok;
}
