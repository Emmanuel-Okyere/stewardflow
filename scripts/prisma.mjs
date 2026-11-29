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

// Migrations need a direct (unpooled) connection: the pooler can't hold Prisma's migration lock.
// Use the one Neon / Vercel provide, else derive it from a Neon pooler address ("…-pooler.…").
env.DIRECT_URL ||= env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING || unpooled(env.DATABASE_URL) || env.DATABASE_URL || "";
// a paused serverless database can take a few seconds to wake
env.DIRECT_URL = withParam(env.DIRECT_URL, "connect_timeout", "30");

function unpooled(u) {
  if (!u || !/^postgres(ql)?:\/\//.test(u)) return "";
  try {
    const x = new URL(u);
    if (!x.hostname.includes("-pooler.")) return "";
    x.hostname = x.hostname.replace("-pooler.", ".");
    return x.toString();
  } catch {
    return "";
  }
}

function withParam(u, key, value) {
  if (!u || !/^postgres(ql)?:\/\//.test(u)) return u;
  try {
    const x = new URL(u);
    if (!x.searchParams.has(key)) x.searchParams.set(key, value);
    return x.toString();
  } catch {
    return u;
  }
}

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
