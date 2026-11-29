import { PrismaClient } from "@prisma/client";

// Postgres in production; the unpooled URL is only needed for migrations
process.env.DIRECT_URL ||= process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || "";

/**
 * Serverless Postgres (e.g. Neon's free plan) pauses when idle and takes a few seconds to wake.
 * Prisma's defaults give up after 5s and 10s, so the first visit after a quiet spell would fail.
 */
function withTimeouts(url: string | undefined) {
  if (!url || !/^postgres(ql)?:\/\//.test(url)) return undefined;
  const u = new URL(url);
  if (!u.searchParams.has("connect_timeout")) u.searchParams.set("connect_timeout", "20");
  if (!u.searchParams.has("pool_timeout")) u.searchParams.set("pool_timeout", "20");
  return u.toString();
}

const g = globalThis as unknown as { prisma?: PrismaClient };
const datasourceUrl = withTimeouts(process.env.DATABASE_URL);
export const db = g.prisma ?? new PrismaClient(datasourceUrl ? { datasourceUrl } : undefined);
if (process.env.NODE_ENV !== "production") g.prisma = db;

const isSqlite = (process.env.DATABASE_URL ?? "").startsWith("file:");

/** Case-insensitive "contains" on both Postgres (needs mode) and SQLite (already insensitive, no mode option) */
export const icontains = (value: string) =>
  (isSqlite ? { contains: value } : { contains: value, mode: "insensitive" }) as { contains: string };
