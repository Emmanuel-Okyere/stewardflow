"use server";
import { redirect } from "next/navigation";
import { checkCode } from "@/lib/two-step";
import { currentChallenge, enrol, finishChallenge, finishEnrolAtSignIn } from "@/lib/signin";

type R = { error?: string } | null;

export async function enterCode(_: R, fd: FormData): Promise<R> {
  const c = await currentChallenge();
  if (!c || c.secret) redirect("/login");
  const r = await checkCode(c.user.id, fd.get("code"));
  if (!r.ok) return { error: r.error };
  await finishChallenge(c.user.id, fd.get("remember") === "on");
  redirect(c.next ?? "/dashboard");
}

export async function setUpAtSignIn(_: R, fd: FormData): Promise<R> {
  const c = await currentChallenge();
  if (!c?.secret) redirect("/login");
  const r = await enrol(c.user, c.secret, fd.get("code"), null);
  if (r.error !== undefined) return { error: r.error };
  return finishEnrolAtSignIn(c.user.id, r.codes, c.next);
}
