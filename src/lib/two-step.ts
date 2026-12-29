import "server-only";
import crypto from "crypto";
import { db } from "./db";
import { secret } from "./session";

/**
 * Two-step sign-in with an authenticator app (RFC 6238: SHA-1, 6 digits, 30 seconds: what every app supports).
 * Secrets are encrypted at rest with a key derived from AUTH_SECRET, so changing AUTH_SECRET means everyone
 * has to set up their app again.
 */
const MAX_TRIES = 5;
export const LOCK_MINUTES = 15;

/* ------------------------------ Sealed values ------------------------------ */

const key = (purpose: string) => Buffer.from(crypto.hkdfSync("sha256", secret(), "", `stewardflow:${purpose}`, 32));

/** Encrypts and signs a value (AES-256-GCM). A value sealed for one purpose can't be opened for another. */
export function seal(purpose: string, value: unknown) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(purpose), iv);
  const data = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64url");
}

export function unseal<T>(purpose: string, sealed: string | null | undefined): T | null {
  if (!sealed) return null;
  try {
    const b = Buffer.from(sealed, "base64url");
    const d = crypto.createDecipheriv("aes-256-gcm", key(purpose), b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")) as T;
  } catch {
    return null;
  }
}

/* ---------------------------------- Codes ---------------------------------- */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const newSecret = () => Array.from(crypto.randomBytes(32), (b) => B32[b & 31]).join("");

function fromBase32(s: string) {
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of s) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) { bits -= 8; out.push((value >>> bits) & 255); value &= (1 << bits) - 1; }
  }
  return Buffer.from(out);
}

export function codeAt(secretText: string, step: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac("sha1", fromBase32(secretText)).update(msg).digest();
  const o = h[h.length - 1]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

export const stepNow = () => Math.floor(Date.now() / 30_000);

/** The step a code belongs to (one either side of now, for phones whose clock is slightly off) */
export function matchStep(secretText: string, code: string) {
  const now = stepNow();
  let found: number | null = null;
  for (const step of [now - 1, now, now + 1]) {
    if (crypto.timingSafeEqual(Buffer.from(codeAt(secretText, step)), Buffer.from(code))) found = step;
  }
  return found;
}

export const cleanCode = (raw: unknown) => String(raw ?? "").replace(/[\s-]/g, "").toLowerCase();

export const otpauth = (secretText: string, email: string) =>
  `otpauth://totp/${encodeURIComponent(`StewardFlow:${email}`)}?secret=${secretText}&issuer=StewardFlow&algorithm=SHA1&digits=6&period=30`;

/* ------------------------------- Backup codes ------------------------------- */

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // no look-alikes
export const randomText = (n: number) => Array.from({ length: n }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("");
const hashCode = (code: string) => crypto.createHmac("sha256", key("backup-codes")).update(code).digest("base64url");

export function newBackupCodes() {
  const codes = Array.from({ length: 8 }, () => randomText(8));
  return { shown: codes.map((c) => `${c.slice(0, 4)}-${c.slice(4)}`), stored: codes.map(hashCode).join(",") };
}

/* -------------------------------- Checking -------------------------------- */

export const sealSecret = (s: string) => seal("totp", s);

/**
 * Checks a code from the app, or uses up a backup code. Every try is counted before it is checked, so many
 * tries at once can't get past the limit; a code from the app works only once.
 */
export async function checkCode(userId: string, raw: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const locked = { ok: false as const, error: `Too many wrong codes. Try again in ${LOCK_MINUTES} minutes.` };
  const wrong = { ok: false as const, error: "That code didn't work. Try the newest one." };
  const code = cleanCode(raw);
  if (!code) return { ok: false, error: "Enter the code" };

  const counted = await db.user.updateMany({
    where: { id: userId, OR: [{ twoStepLockedUntil: null }, { twoStepLockedUntil: { lt: new Date() } }] },
    data: { twoStepFails: { increment: 1 } },
  });
  if (!counted.count) return locked;
  const u = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (u.twoStepFails > MAX_TRIES) {
    await db.user.update({ where: { id: userId }, data: { twoStepFails: 0, twoStepLockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } });
    return locked;
  }

  const clear = { twoStepFails: 0, twoStepLockedUntil: null };
  if (/^\d{6}$/.test(code)) {
    const secretText = unseal<string>("totp", u.totpSecret);
    const step = secretText ? matchStep(secretText, code) : null;
    if (step === null) return wrong;
    const used = await db.user.updateMany({
      where: { id: userId, totpSecret: u.totpSecret, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] },
      data: { totpLastStep: step, ...clear },
    });
    return used.count ? { ok: true } : { ok: false, error: "That code was already used. Wait for the next one." };
  }
  const h = hashCode(code);
  const left = u.backupCodes.split(",").filter(Boolean);
  if (!left.includes(h)) return wrong;
  const used = await db.user.updateMany({
    where: { id: userId, backupCodes: u.backupCodes },
    data: { backupCodes: left.filter((x) => x !== h).join(","), ...clear },
  });
  return used.count ? { ok: true } : wrong;
}

/** Everything about someone's authenticator, wiped (they set it up again, or it is off) */
export const clearedAuthenticator = {
  totpSecret: null, totpLastStep: null, backupCodes: "", twoStepAt: null, twoStepFails: 0, twoStepLockedUntil: null,
} as const;
