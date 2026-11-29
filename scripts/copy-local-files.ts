/**
 * One-off: copies files that were saved on this computer's disk (./storage) into the database,
 * for any signature, attachment or logo the database refers to but doesn't hold yet.
 * Safe to run more than once; existing files are left alone.   npx tsx --env-file=.env scripts/copy-local-files.ts
 */
import { promises as fs } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  const keys = new Set<string>();
  const add = (k: string | null | undefined) => k && keys.add(k);
  (await db.user.findMany({ select: { signatureKey: true } })).forEach((u) => add(u.signatureKey));
  (await db.request.findMany({ select: { requesterSignatureKey: true } })).forEach((r) => add(r.requesterSignatureKey));
  (await db.requestApproval.findMany({ select: { signatureKey: true } })).forEach((a) => add(a.signatureKey));
  (await db.attachment.findMany({ select: { blobKey: true } })).forEach((a) => add(a.blobKey));
  (await db.organization.findMany({ select: { logoKey: true } })).forEach((o) => add(o.logoKey));

  const have = new Set((await db.storedFile.findMany({ select: { key: true } })).map((f) => f.key));
  let copied = 0;
  for (const key of keys) {
    if (have.has(key)) continue;
    const full = path.join(process.cwd(), "storage", key);
    const data = await fs.readFile(full).catch(() => null);
    if (!data) continue;
    const contentType = await fs.readFile(full + ".meta", "utf8").catch(() => "application/octet-stream");
    await db.storedFile.create({ data: { key, contentType, size: data.length, data: new Uint8Array(data) } });
    console.log("copied", key);
    copied++;
  }
  console.log(`${copied} file(s) copied into the database`);
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
