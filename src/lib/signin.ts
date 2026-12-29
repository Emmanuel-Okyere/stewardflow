import "server-only";
import crypto from "crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { ACCESS_COOKIE, REFRESH_COOKIE, cookieOptions, secret } from "./session";
import { issueTokens, revokeAllForUser } from "./tokens";
import { matchStep, newBackupCodes, newSecret, clearedAuthenticator, cleanCode, seal, sealSecret, unseal } from "./two-step";
import { queueNotices } from "./notify";

/**
 * Every way in (password, invitation, password reset) ends here, so two-step sign-in can't be walked around.
 *   password right -> known device, or two-step off -> signed in
 *                  -> otherwise a sealed 10-minute "challenge" cookie, and /login/code asks for the code
 *                     (or walks through setting up the app, the first time)
 */
const CHALLENGE_COOKIE = "sf_challenge";
const DEVICE_COOKIE = "sf_device";
const CODES_COOKIE = "sf_codes";
const DEVICE_DAYS = 90;

type Person = { id: string; passwordHash: string | null; twoStep: boolean };
type Challenge = { user: string; print: string; exp: number; next: string | null; secret?: string };

/** Changes with the password, so a half-finished sign-in dies when the password does */
const print = (u: Person) => crypto.createHmac("sha256", secret()).update(`challenge:${u.id}:${u.passwordHash}`).digest("base64url");
const hash = (raw: string) => crypto.createHash("sha256").update(raw).digest("hex");

async function openSession(userId: string) {
  const h = await headers();
  const pair = await issueTokens(userId, {
    userAgent: h.get("user-agent"),
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
  });
  const jar = await cookies();
  jar.set(ACCESS_COOKIE, pair.accessToken, cookieOptions(pair.accessTokenExpiresIn));
  jar.set(REFRESH_COOKIE, pair.refreshToken!, cookieOptions(pair.refreshTokenExpiresIn));
  return pair.sessionId;
}

/** Remember this browser for this person, for 90 days from their latest sign-in on it */
async function rememberDevice(userId: string, familyId: string) {
  const jar = await cookies();
  const old = jar.get(DEVICE_COOKIE)?.value;
  const raw = old && /^[\w-]{40,}$/.test(old) ? old : crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + DEVICE_DAYS * 86400_000);
  const tokenHash = hash(raw);
  await db.trustedDevice.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
  await db.trustedDevice.upsert({
    where: { userId_tokenHash: { userId, tokenHash } },
    create: { userId, tokenHash, familyId, expiresAt },
    update: { familyId, expiresAt },
  });
  jar.set(DEVICE_COOKIE, raw, cookieOptions(DEVICE_DAYS * 86400));
}

async function knownDevice(userId: string) {
  const raw = (await cookies()).get(DEVICE_COOKIE)?.value;
  if (!raw) return false;
  return !!(await db.trustedDevice.findFirst({ where: { userId, tokenHash: hash(raw), expiresAt: { gt: new Date() } }, select: { id: true } }));
}

/** After the password (or a link that proves who they are): sign in, or ask for the code. Always redirects. */
export async function continueSignIn(user: Person, next: string | null = null): Promise<never> {
  if (user.twoStep) {
    const { totpSecret } = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { totpSecret: true } });
    if (!totpSecret || !(await knownDevice(user.id))) {
      const c: Challenge = { user: user.id, print: print(user), exp: Date.now() + 10 * 60_000, next, ...(totpSecret ? {} : { secret: newSecret() }) };
      (await cookies()).set(CHALLENGE_COOKIE, seal("challenge", c), cookieOptions(600));
      redirect("/login/code");
    }
    await rememberDevice(user.id, await openSession(user.id));
  } else {
    await openSession(user.id);
  }
  redirect(next ?? "/dashboard");
}

/** The sign-in waiting for a code in this browser */
export async function currentChallenge() {
  const c = unseal<Challenge>("challenge", (await cookies()).get(CHALLENGE_COOKIE)?.value);
  if (!c || c.exp < Date.now()) return null;
  const user = await db.user.findUnique({ where: { id: c.user } });
  if (!user?.isActive || !user.twoStep || print(user) !== c.print) return null;
  if (!user.totpSecret && !c.secret) return null; // reset in the meantime: start again
  return { user, next: c.next, secret: user.totpSecret ? null : c.secret! };
}

export async function finishChallenge(userId: string, remember: boolean) {
  const familyId = await openSession(userId);
  if (remember) await rememberDevice(userId, familyId);
  (await cookies()).delete(CHALLENGE_COOKIE);
}

/**
 * Save a new authenticator after checking the first code from it. Other sign-ins and remembered devices end.
 * `replacing` is the stored secret it takes over from (null the first time).
 */
export async function enrol(user: { id: string }, secretText: string, raw: unknown, replacing: string | null) {
  const code = cleanCode(raw);
  const step = /^\d{6}$/.test(code) ? matchStep(secretText, code) : null;
  if (step === null) return { error: "That code didn't match. Try the newest one, and check your phone's time is right." };
  const { shown, stored } = newBackupCodes();
  const saved = await db.user.updateMany({
    where: { id: user.id, totpSecret: replacing },
    data: { ...clearedAuthenticator, twoStep: true, twoStepAt: new Date(), totpSecret: sealSecret(secretText), totpLastStep: step, backupCodes: stored },
  });
  if (!saved.count) return { error: "Your authenticator was just changed somewhere else. Start again." };
  await db.trustedDevice.deleteMany({ where: { userId: user.id } });
  queueNotices([
    {
      userId: user.id,
      kind: "security",
      subject: "Two-step sign-in is set up",
      sms: "An authenticator app was just set up for your StewardFlow account. If this wasn't you, contact your church administrator.",
      html: `<p>An authenticator app was just set up for your StewardFlow account.</p><p>If this wasn't you, contact your church administrator straight away.</p>`,
    },
  ]);
  return { codes: shown };
}

/** Setting up at sign-in: signs in and shows the backup codes */
export async function finishEnrolAtSignIn(userId: string, codes: string[], next: string | null): Promise<never> {
  await revokeAllForUser(userId, "two-step sign-in set up");
  await finishChallenge(userId, true);
  return showCodes(userId, codes, next);
}

/** Setting up while signed in: this device stays, the others go */
export async function finishEnrolSignedIn(userId: string, sessionId: string, codes: string[]): Promise<never> {
  await revokeAllForUser(userId, "two-step sign-in set up", sessionId);
  await rememberDevice(userId, sessionId);
  return showCodes(userId, codes, null);
}

/** Backup codes travel in a sealed cookie, so refreshing the page doesn't lose them */
async function showCodes(user: string, codes: string[], next: string | null): Promise<never> {
  (await cookies()).set(CODES_COOKIE, seal("codes", { user, codes, next, exp: Date.now() + 15 * 60_000 }), cookieOptions(900));
  redirect("/two-step/codes");
}

export async function readCodes(userId: string) {
  const c = unseal<{ user: string; codes: string[]; next: string | null; exp: number }>("codes", (await cookies()).get(CODES_COOKIE)?.value);
  return c && c.user === userId && c.exp > Date.now() ? c : null;
}

export async function forgetCodes() {
  (await cookies()).delete(CODES_COOKIE);
}
