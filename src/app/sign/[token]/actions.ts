"use server";
import { openSigningLink } from "@/lib/outside";
import { decodeDataUrl, deleteFile, newKey, putFile } from "@/lib/storage";
import { acknowledgeReceipt } from "@/lib/workflow";

/** Public: the private link is the only thing that lets someone in */
export async function signByLink(_: unknown, fd: FormData): Promise<{ error?: string; done?: boolean }> {
  const r = await openSigningLink(String(fd.get("token") || ""));
  if (!r) return { error: "This link can no longer be used. Ask the church for a new one." };
  if (r.signed) return { done: true };
  const drawn = String(fd.get("signature") || "");
  if (!drawn) return { error: "Please sign first" };
  let key: string | null = null;
  try {
    const img = decodeDataUrl(drawn);
    key = await putFile(newKey("signatures", `receiver${img.ext}`), img.data, img.contentType);
    await acknowledgeReceipt(r.id, r.sentById, { via: "LINK", token: r.tokenHash, name: r.name, phone: r.phone, signatureKey: key });
  } catch (e) {
    if (key) await deleteFile(key);
    return { error: e instanceof Error ? e.message : "Something went wrong" };
  }
  return { done: true };
}
