"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { cancelSigning, preparePaper, receiverFrom, sendSigningLink } from "@/lib/outside";
import { decodeDataUrl, deleteFile, maxRequestBytes, maxUploadBytes, newKey, putFile } from "@/lib/storage";
import { acknowledgeReceipt } from "@/lib/workflow";

type R = { error?: string; testLink?: string } | null;
const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
const id = (fd: FormData) => String(fd.get("requestId") || "");

/** Send a link, or prepare a form to print */
export async function askOutside(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  let testLink: string | null = null;
  try {
    const who = await receiverFrom(id(fd), user, fd.get("name"), fd.get("phone"));
    if (fd.get("via") === "LINK") testLink = await sendSigningLink(id(fd), user.id, who);
    else await preparePaper(id(fd), user.id, who);
  } catch (e) {
    return { error: msg(e) };
  }
  revalidatePath(`/requests/${id(fd)}`);
  return testLink ? { testLink } : {};
}

export async function cancelOutside(fd: FormData) {
  const user = await requireUser();
  await cancelSigning(id(fd), user.id);
  revalidatePath(`/requests/${id(fd)}`);
}

/** They signed on the member's own device */
export async function signHere(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  let key: string | null = null;
  try {
    const who = await receiverFrom(id(fd), user, fd.get("name"), fd.get("phone"));
    const drawn = String(fd.get("signature") || "");
    if (!drawn) return { error: "Please sign first" };
    const img = decodeDataUrl(drawn);
    key = await putFile(newKey("signatures", `receiver${img.ext}`), img.data, img.contentType);
    await acknowledgeReceipt(id(fd), user.id, { ...who, via: "HERE", signatureKey: key });
  } catch (e) {
    if (key) await deleteFile(key);
    return { error: msg(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/requests/${id(fd)}?done=received`);
}

/** They signed the printed form; a photo or scan of it is kept with the request */
export async function signedOnPaper(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  const requestId = id(fd);
  const files = fd.getAll("receipts").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "Add a photo of the signed form" };
  if (files.some((f) => !/^(image\/(png|jpe?g|webp|heic|gif)|application\/pdf)$/.test(f.type))) return { error: "Add a photo or a PDF" };
  if (files.some((f) => f.size > maxUploadBytes()) || files.reduce((n, f) => n + f.size, 0) > maxRequestBytes()) return { error: "That file is too large" };
  const keys: string[] = [];
  try {
    const r = await db.request.findUnique({ where: { id: requestId }, select: { signVia: true, signName: true, signPhone: true } });
    if (r?.signVia !== "PAPER") return { error: "Print the form for them to sign first" };
    const who = await receiverFrom(requestId, user, r.signName, r.signPhone);
    for (const f of files) keys.push(await putFile(newKey(`attachments/${requestId}`, f.name), Buffer.from(await f.arrayBuffer()), f.type));
    // the copy is listed first, so the money is never marked received without it
    await db.attachment.createMany({ data: files.map((f, i) => ({ requestId, uploadedById: user.id, fileName: f.name.slice(0, 200), contentType: f.type, size: f.size, blobKey: keys[i]!, kind: "SIGNED" })) });
    await acknowledgeReceipt(requestId, user.id, { ...who, via: "PAPER", signatureKey: null });
  } catch (e) {
    if (keys.length) await db.attachment.deleteMany({ where: { blobKey: { in: keys } } });
    await Promise.all(keys.map(deleteFile));
    return { error: msg(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/requests/${requestId}?done=received`);
}
