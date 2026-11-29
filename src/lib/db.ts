import { PrismaClient } from "@prisma/client";

// Postgres in production; the unpooled URL is only needed for migrations
process.env.DIRECT_URL ||= process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || "";

const g = globalThis as unknown as { prisma?: PrismaClient };
export const db = g.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") g.prisma = db;

const isSqlite = (process.env.DATABASE_URL ?? "").startsWith("file:");

/** Case-insensitive "contains" on both Postgres (needs mode) and SQLite (already insensitive, no mode option) */
export const icontains = (value: string) =>
  (isSqlite ? { contains: value } : { contains: value, mode: "insensitive" }) as { contains: string };
