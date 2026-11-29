#!/usr/bin/env node
/**
 * Runs the Prisma CLI against the right database.
 *
 *   DATABASE_URL="file:./dev.db"      -> SQLite (local development): uses a generated SQLite copy of the schema
 *   DATABASE_URL="postgresql://..."  -> Postgres (Vercel / production): uses prisma/schema.prisma as is
 *
 * Usage: node scripts/prisma.mjs <prisma args>, e.g. `generate`, `db push`, `migrate deploy`
 */
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const main = path.join(root, "prisma", "schema.prisma");
const url = process.env.DATABASE_URL ?? "";
const args = process.argv.slice(2);
const env = { ...process.env };

// Neon / Vercel Postgres expose an unpooled URL for migrations; fall back to DATABASE_URL
env.DIRECT_URL ||= env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING || env.DATABASE_URL || "";

let schema = main;
if (url.startsWith("file:")) {
  const sqlite = readFileSync(main, "utf8").replace(
    /datasource db \{[\s\S]*?\n\}/,
    'datasource db {\n  provider = "sqlite"\n  url      = env("DATABASE_URL")\n}',
  );
  schema = path.join(root, "prisma", "schema.sqlite.prisma");
  writeFileSync(schema, `// GENERATED from schema.prisma for local SQLite development. Do not edit.\n${sqlite}`);
  if (args[0] === "migrate") {
    console.error("Migrations are for Postgres. With SQLite locally, use `npm run db:push`.");
    process.exit(1);
  }
} else if (!url) {
  if (args[0] !== "generate") {
    console.error("DATABASE_URL is not set");
    process.exit(1);
  }
  env.DATABASE_URL = "postgresql://build:build@localhost:5432/build"; // generate doesn't connect
  env.DIRECT_URL ||= env.DATABASE_URL;
}

const r = spawnSync("npx", ["prisma", ...args, "--schema", schema], { stdio: "inherit", env, cwd: root });
process.exit(r.status ?? 1);
