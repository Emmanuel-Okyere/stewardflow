"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

type R = { error?: string; ok?: string } | null;

/** Save the report on screen (its settings) for everyone with report access */
export async function saveReport(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  if (!user.canViewReports) return { error: "You don't have access to reports" };
  const name = String(fd.get("name") || "").trim().slice(0, 80);
  const params = String(fd.get("params") || "").slice(0, 1000);
  if (!name) return { error: "Give the report a name" };
  await db.savedReport.create({ data: { name, params, createdById: user.id } });
  revalidatePath("/reports");
  return { ok: `Saved as "${name}"` };
}

/** The person who saved it, or an administrator, can remove it */
export async function deleteReport(fd: FormData) {
  const user = await requireUser();
  const r = await db.savedReport.findUnique({ where: { id: String(fd.get("id")) } });
  if (!r || (r.createdById !== user.id && !user.isAdmin)) return;
  await db.savedReport.delete({ where: { id: r.id } });
  revalidatePath("/reports");
}
