import "server-only";

/**
 * Optional home for images (signatures, receipts, photos, the logo). On when CLOUDINARY_URL is set
 * (the line Cloudinary gives you to copy), or the three separate CLOUDINARY_* settings.
 * Images are "authenticated": Cloudinary won't show them to anyone without a signed link, and the app never
 * hands one out. They're fetched here and streamed through /api/files after the usual access check.
 * PDFs and other files stay in the normal storage, as free Cloudinary accounts can restrict PDF delivery.
 */
const FORMATS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
const KEY = /\.cld\.(jpg|png|webp|gif)$/;
const TIMEOUT = 20_000;

/** Cloudinary's copy button includes the name ("CLOUDINARY_URL=cloudinary://…"), so allow for it being pasted whole */
const pastedUrl = () => (process.env.CLOUDINARY_URL ?? "").trim().replace(/^CLOUDINARY_URL\s*=\s*/, "").replace(/^["']|["']$/g, "");

function settings() {
  // cloudinary://<api key>:<api secret>@<cloud name>; the untouched example, with its < >, counts as not set
  const url = /^cloudinary:\/\/([^:@<>]+):([^:@<>]+)@([^/?<>]+)/.exec(pastedUrl());
  if (url) return { cloud_name: url[3]!, api_key: url[1]!, api_secret: url[2]! };
  const cloud_name = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const api_key = process.env.CLOUDINARY_API_KEY?.trim();
  const api_secret = process.env.CLOUDINARY_API_SECRET?.trim();
  return cloud_name && api_key && api_secret ? { cloud_name, api_key, api_secret } : null;
}

export const cloudinaryTakes = (contentType: string) => !!settings() && contentType in FORMATS;

/** The key itself says where the file lives, so older files are never looked for in the wrong place */
export const inCloudinary = (key: string) => KEY.test(key);

const publicId = (key: string) => `stewardflow/${key.replace(KEY, "")}`;

async function client() {
  const auth = settings();
  if (!auth) throw new Error("Cloudinary settings are missing");
  // The package reads this setting itself when it loads, and stops if it isn't tidy
  const url = pastedUrl();
  if (url.startsWith("cloudinary://")) process.env.CLOUDINARY_URL = url;
  else delete process.env.CLOUDINARY_URL;
  return { auth, v2: (await import("cloudinary")).v2 };
}

/** Saves the image and returns the key to remember it by */
export async function putImage(key: string, data: Buffer, contentType: string) {
  const { auth, v2 } = await client();
  const saved = `${key.replace(/\.[a-z0-9]+$/, "")}.cld.${FORMATS[contentType]}`;
  await new Promise<void>((resolve, reject) => {
    v2.uploader
      .upload_stream(
        { ...auth, public_id: publicId(saved), resource_type: "image", type: "authenticated", overwrite: true, timeout: TIMEOUT },
        (error, result) => (result && !error ? resolve() : reject(new Error(error?.message ?? "Upload failed"))),
      )
      .end(data);
  });
  return saved;
}

export async function getImage(key: string): Promise<{ data: Buffer; contentType: string } | null> {
  const { auth, v2 } = await client();
  const format = KEY.exec(key)![1]!;
  const url = v2.utils.private_download_url(publicId(key), format, {
    ...auth, resource_type: "image", type: "authenticated", expires_at: Math.floor(Date.now() / 1000) + 60,
  });
  const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), cache: "no-store" });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Cloudinary answered ${r.status}`);
  return { data: Buffer.from(await r.arrayBuffer()), contentType: TYPES[format]! };
}

export async function deleteImage(key: string) {
  const { auth, v2 } = await client();
  // The package's types leave out the sign-in options, which it does accept here
  const options = { ...auth, resource_type: "image" as const, type: "authenticated" as const, invalidate: true, timeout: TIMEOUT };
  await v2.uploader.destroy(publicId(key), options);
}
