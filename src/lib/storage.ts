import "server-only";
import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import { cloudinaryTakes, deleteImage, getImage, inCloudinary, putImage } from "./cloudinary";

/**
 * File storage for signatures, attachments and the church logo.
 * Images go to Cloudinary when it's set up (see cloudinary.ts). Everything else, in order of preference:
 *  - Vercel Blob (private store): BLOB_READ_WRITE_TOKEN is set (connect a Blob store to the Vercel project)
 *  - Azure Blob Storage: AZURE_STORAGE_CONNECTION_STRING is set
 *  - Database (StoredFile table): on Vercel with no Blob store, any Postgres database, or FILE_STORAGE=database.
 *    Works out of the box; uploads are capped smaller to keep the database lean.
 *  - Local disk (./storage): local development with SQLite only
 * Files are never linked to directly: they are streamed through /api/files/<key> after an access check.
 */
const LOCAL_ROOT = path.join(process.cwd(), "storage");

type Provider = "vercel" | "azure" | "database" | "local";
export function storageProvider(): Provider {
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) return "vercel";
  if (process.env.AZURE_STORAGE_CONNECTION_STRING) return "azure";
  if (process.env.FILE_STORAGE === "database" || process.env.VERCEL) return "database";
  // A shared Postgres database (e.g. Neon used from a laptop): keep files with the data,
  // otherwise they'd only exist on this computer and show as broken images everywhere else
  if (!(process.env.DATABASE_URL ?? "").startsWith("file:")) return "database";
  return "local";
}

/** Largest single file accepted. Smaller when files live in the database. */
export function maxUploadBytes() {
  const byStorage = storageProvider() === "database" ? 2 * 1024 * 1024 : 8 * 1024 * 1024;
  return Math.min(byStorage, maxRequestBytes());
}

/** Everything sent in one form submit. Vercel functions accept about 4.5 MB per request. */
export function maxRequestBytes() {
  return process.env.VERCEL ? 4 * 1024 * 1024 : 12 * 1024 * 1024;
}


async function azure() {
  const { BlobServiceClient } = await import("@azure/storage-blob");
  const svc = BlobServiceClient.fromConnectionString(process.env.AZURE_STORAGE_CONNECTION_STRING!);
  const c = svc.getContainerClient(process.env.AZURE_STORAGE_CONTAINER || "stewardflow");
  await c.createIfNotExists();
  return c;
}

function safeKey(key: string) {
  const norm = path.posix.normalize(key).replace(/^\/+/, "");
  if (norm.startsWith("..") || norm.includes("\0")) throw new Error("Invalid key");
  return norm;
}

export function newKey(folder: string, fileName: string) {
  const ext = path.extname(fileName).toLowerCase().replace(/[^a-z0-9.]/g, "").slice(0, 8);
  // random part makes keys unguessable, so a key in a log reveals nothing
  return `${folder}/${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext}`;
}

/** Saves a file and returns the key to store: always use the returned one, it can differ from the one passed in */
export async function putFile(key: string, data: Buffer, contentType: string) {
  key = safeKey(key);
  if (cloudinaryTakes(contentType)) {
    try {
      return await putImage(key, data, contentType);
    } catch (e) {
      // Never lose someone's upload because Cloudinary is down or full: keep it in the normal storage
      console.error("[storage] Cloudinary upload failed, saved in the normal storage instead:", e instanceof Error ? e.message : e);
    }
  }
  const provider = storageProvider();
  if (provider === "vercel") {
    const { put } = await import("@vercel/blob");
    await put(key, data, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: true });
  } else if (provider === "database") {
    const { db } = await import("./db");
    const bytes = new Uint8Array(data); // Prisma Bytes wants a plain Uint8Array
    await db.storedFile.upsert({
      where: { key },
      create: { key, contentType, size: bytes.length, data: bytes },
      update: { contentType, size: bytes.length, data: bytes },
    });
  } else if (provider === "azure") {
    const c = await azure();
    await c.getBlockBlobClient(key).uploadData(data, { blobHTTPHeaders: { blobContentType: contentType } });
  } else {
    const full = path.join(LOCAL_ROOT, key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, data);
    await fs.writeFile(full + ".meta", contentType);
  }
  return key;
}

export async function getFile(key: string): Promise<{ data: Buffer; contentType: string } | null> {
  key = safeKey(key);
  if (inCloudinary(key)) {
    return getImage(key).catch((e) => {
      console.error("[storage] Cloudinary read failed:", e instanceof Error ? e.message : e);
      return null;
    });
  }
  const provider = storageProvider();
  const fromPrimary = await readPrimary(provider, key).catch(() => null);
  if (fromPrimary) return fromPrimary;
  // Files saved in the database earlier (before a Blob store was connected) keep working
  if (provider !== "database") return readDatabase(key).catch(() => null);
  // …and files saved on this computer's disk before files moved into the database
  if (!process.env.VERCEL) return readPrimary("local", key).catch(() => null);
  return null;
}

async function readDatabase(key: string) {
  const { db } = await import("./db");
  const row = await db.storedFile.findUnique({ where: { key } });
  return row ? { data: Buffer.from(row.data), contentType: row.contentType } : null;
}

async function readPrimary(provider: Provider, key: string): Promise<{ data: Buffer; contentType: string } | null> {
  if (provider === "database") return readDatabase(key);
  if (provider === "vercel") {
    const { get } = await import("@vercel/blob");
    const r = await get(key, { access: "private" });
    if (!r || r.statusCode !== 200) return null;
    return { data: Buffer.from(await new Response(r.stream).arrayBuffer()), contentType: r.blob.contentType || "application/octet-stream" };
  }
  if (provider === "azure") {
    const blob = (await azure()).getBlockBlobClient(key);
    if (!(await blob.exists())) return null;
    const props = await blob.getProperties();
    return { data: await blob.downloadToBuffer(), contentType: props.contentType || "application/octet-stream" };
  }
  const full = path.join(LOCAL_ROOT, key);
  const data = await fs.readFile(full);
  const contentType = await fs.readFile(full + ".meta", "utf8").catch(() => "application/octet-stream");
  return { data, contentType };
}

/** Best-effort delete (attachments removed from a draft); a stray file is harmless */
export async function deleteFile(key: string) {
  try {
    key = safeKey(key);
    if (inCloudinary(key)) return await deleteImage(key);
    const provider = storageProvider();
    if (provider === "vercel") {
      const { del } = await import("@vercel/blob");
      await del(key);
    } else if (provider === "azure") {
      await (await azure()).getBlockBlobClient(key).deleteIfExists();
    } else if (provider === "database") {
      // handled below
    } else {
      await fs.rm(path.join(LOCAL_ROOT, key), { force: true });
      await fs.rm(path.join(LOCAL_ROOT, key + ".meta"), { force: true });
    }
    const { db } = await import("./db");
    await db.storedFile.deleteMany({ where: { key } });
  } catch (e) {
    console.error("[storage] delete failed", e);
  }
}

/** Accepts a data URL (from the signature pad) and returns buffer + mime */
export function decodeDataUrl(dataUrl: string) {
  const m = /^data:(image\/(png|jpeg|webp));base64,(.+)$/.exec(dataUrl);
  if (!m) throw new Error("Unsupported image");
  const data = Buffer.from(m[3]!, "base64");
  if (data.length > 2 * 1024 * 1024) throw new Error("Image too large");
  return { data, contentType: m[1]!, ext: m[2] === "jpeg" ? ".jpg" : `.${m[2]}` };
}

export function fileUrl(key: string | null | undefined) {
  return key ? `/api/files/${key}` : null;
}
