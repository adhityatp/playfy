#!/usr/bin/env node
/**
 * Prints AUTH_PASSWORD_HASH for .env (scrypt, same format as server/src/lib/crypto.ts).
 * Usage: node scripts/hash-password.mjs "my password"
 */
import { randomBytes, scryptSync } from "node:crypto";

const N = 16384;
const r = 8;
const p = 1;

const password = process.argv[2];
if (!password) {
  console.error('Usage: node scripts/hash-password.mjs "password"');
  process.exit(1);
}

const salt = randomBytes(16);
const hash = scryptSync(password, salt, 64, { N, r, p, maxmem: 128 * N * r * 2 });
const b64 = (buf) => buf.toString("base64url");
console.log(`scrypt$${N}$${r}$${p}$${b64(salt)}$${b64(hash)}`);
