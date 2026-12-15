import { randomInt } from "node:crypto";

const ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Letters only; ambiguous glyphs removed so captcha is readable. */
const CAPTCHA_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";

export function randomId(length = 16): string {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
  }
  return out;
}

export function captchaCode(length = 5): string {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += CAPTCHA_ALPHABET[randomInt(CAPTCHA_ALPHABET.length)];
  }
  return out;
}

export const ID_PATTERN = /^[A-Za-z0-9]{8,32}$/;
