"use server";
import { redirect } from "next/navigation";
import { requireUser, safeNext } from "@/lib/auth";
import { db } from "@/lib/db";
import { checkCode, cleanCode, matchStep, unseal } from "@/lib/two-step";
import { enrol, finishEnrolSignedIn, forgetCodes, readCodes } from "@/lib/signin";

type R = { error?: string } | null;

/** Set up the app while signed in, or move to a new phone (which needs a code from the old one, or a backup code) */
export async function setUpSignedIn(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  const setup = unseal<{ user: string; secret: string; exp: number }>("setup", String(fd.get("setup") || ""));
  if (!setup || setup.user !== user.id || setup.exp < Date.now()) return { error: "This page has been open too long. Refresh it and scan again." };
  const { totpSecret } = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { totpSecret: true } });
  if (totpSecret) {
    // the new code first, so a slip there doesn't use up the old one
    const code = cleanCode(fd.get("code"));
    if (!/^\d{6}$/.test(code) || matchStep(setup.secret, code) === null) return { error: "The code from the new phone didn't match. Try the newest one." };
    const old = await checkCode(user.id, fd.get("current"));
    if (!old.ok) return { error: `Current code: ${old.error}` };
  }
  const r = await enrol(user, setup.secret, fd.get("code"), totpSecret);
  if (r.error !== undefined) return { error: r.error };
  return finishEnrolSignedIn(user.id, user.sessionId, r.codes);
}

export async function codesSaved() {
  const user = await requireUser();
  const c = await readCodes(user.id);
  await forgetCodes();
  redirect(safeNext(c?.next) ?? "/dashboard");
}
