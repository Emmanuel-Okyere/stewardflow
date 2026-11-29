import crypto from "crypto";
import { db } from "./db";
import { REFRESH_TTL_SECONDS, signAccessToken, ACCESS_TTL_SECONDS } from "./session";

/**
 * Refresh-token rotation with reuse detection.
 *
 *  login    -> new family F, refresh token R1 (hash stored), access token (sid = F)
 *  refresh  -> R1 is revoked + replaced by R2, new access token
 *  reuse    -> if R1 is presented again after rotation, the whole family is revoked
 *              (someone else holds a copy), so both parties are signed out.
 *
 * A short grace window allows parallel browser requests that raced on the same
 * refresh token: they get a fresh access token without a second rotation.
 */
const GRACE_MS = 30_000;

export type TokenPair = {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string | null; // null = keep the current refresh cookie (grace path)
  refreshTokenExpiresIn: number;
  userId: string;
  sessionId: string;
};
type Meta = { userAgent?: string | null; ip?: string | null };

const hash = (raw: string) => crypto.createHash("sha256").update(raw).digest("hex");
const newRaw = () => crypto.randomBytes(48).toString("base64url");

export async function issueTokens(userId: string, meta: Meta = {}): Promise<TokenPair> {
  const familyId = crypto.randomUUID();
  const raw = newRaw();
  await db.refreshToken.create({
    data: {
      userId,
      familyId,
      tokenHash: hash(raw),
      expiresAt: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000),
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
      ip: meta.ip ?? null,
    },
  });
  await db.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  return {
    accessToken: await signAccessToken(userId, familyId),
    accessTokenExpiresIn: ACCESS_TTL_SECONDS,
    refreshToken: raw,
    refreshTokenExpiresIn: REFRESH_TTL_SECONDS,
    userId,
    sessionId: familyId,
  };
}

export async function rotateRefreshToken(raw: string | undefined | null, meta: Meta = {}, retried = false): Promise<TokenPair | null> {
  if (!raw) return null;
  const current = await db.refreshToken.findUnique({ where: { tokenHash: hash(raw) }, include: { user: true } });
  if (!current) return null;
  if (!current.user.isActive) {
    await revokeFamily(current.familyId, "user deactivated");
    return null;
  }

  if (current.revokedAt) {
    const raced = current.replacedById && Date.now() - current.revokedAt.getTime() < GRACE_MS;
    if (raced) {
      const live = await db.refreshToken.findFirst({ where: { familyId: current.familyId, revokedAt: null, expiresAt: { gt: new Date() } } });
      if (live) {
        return {
          accessToken: await signAccessToken(current.userId, current.familyId),
          accessTokenExpiresIn: ACCESS_TTL_SECONDS,
          refreshToken: null,
          refreshTokenExpiresIn: REFRESH_TTL_SECONDS,
          userId: current.userId,
          sessionId: current.familyId,
        };
      }
    }
    // Reuse of a rotated token: assume theft and kill the whole session
    if (current.replacedById) await revokeFamily(current.familyId, "refresh token reuse detected");
    return null;
  }
  if (current.expiresAt < new Date()) return null;

  const nextRaw = newRaw();
  const ok = await db.$transaction(async (tx) => {
    const next = await tx.refreshToken.create({
      data: {
        userId: current.userId,
        familyId: current.familyId,
        tokenHash: hash(nextRaw),
        // sliding expiry, capped by nothing else: an idle session ends after 30 days
        expiresAt: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000),
        userAgent: meta.userAgent?.slice(0, 300) ?? current.userAgent,
        ip: meta.ip ?? current.ip,
      },
    });
    // Conditional update guards against two requests rotating the same token at once
    const res = await tx.refreshToken.updateMany({
      where: { id: current.id, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: "rotated", replacedById: next.id },
    });
    if (res.count === 0) throw new Error("race");
    return true;
  }, { maxWait: 10_000, timeout: 15_000 }).catch(() => false);

  if (!ok) {
    if (retried) return null;
    const again = await db.refreshToken.findUnique({ where: { id: current.id }, select: { revokedAt: true } });
    // another request rotated it first -> take the grace path once
    if (again?.revokedAt) return rotateRefreshToken(raw, meta, true);
    // the database was slow or briefly unavailable: keep the current refresh token and carry on
    return {
      accessToken: await signAccessToken(current.userId, current.familyId),
      accessTokenExpiresIn: ACCESS_TTL_SECONDS,
      refreshToken: null,
      refreshTokenExpiresIn: REFRESH_TTL_SECONDS,
      userId: current.userId,
      sessionId: current.familyId,
    };
  }
  return {
    accessToken: await signAccessToken(current.userId, current.familyId),
    accessTokenExpiresIn: ACCESS_TTL_SECONDS,
    refreshToken: nextRaw,
    refreshTokenExpiresIn: REFRESH_TTL_SECONDS,
    userId: current.userId,
    sessionId: current.familyId,
  };
}

export async function revokeFamily(familyId: string, reason = "signed out") {
  await db.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: reason } });
}

export async function revokeByRefreshToken(raw: string | undefined | null) {
  if (!raw) return;
  const t = await db.refreshToken.findUnique({ where: { tokenHash: hash(raw) } });
  if (t) await revokeFamily(t.familyId);
}

export async function revokeAllForUser(userId: string, reason: string, exceptFamilyId?: string) {
  await db.refreshToken.updateMany({
    where: { userId, revokedAt: null, ...(exceptFamilyId ? { familyId: { not: exceptFamilyId } } : {}) },
    data: { revokedAt: new Date(), revokeReason: reason },
  });
}

/** A session (family) is alive while it has an unrevoked, unexpired refresh token */
export async function isSessionActive(familyId: string) {
  const live = await db.refreshToken.findFirst({
    where: { familyId, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  return !!live;
}

export async function listSessions(userId: string) {
  return db.refreshToken.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
}
