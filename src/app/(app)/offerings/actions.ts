"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canEnterOfferings, dayStart, evalAmount, isYmd, todayYmd } from "@/lib/offerings";

type R = { error?: string; ok?: string } | null;

/** Save a service's offerings; "confirm" also locks the week as checked */
export async function saveWeek(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  if (!canEnterOfferings(user)) return { error: "Only the treasury can record offerings" };
  const date = String(fd.get("date") || "");
  if (!isYmd(date)) return { error: "Choose the service date" };
  if (date > todayYmd()) return { error: "This service hasn't happened yet. Offerings can only be recorded on or after the day" };
  const confirm = fd.get("intent") === "confirm";

  const existing = await db.offeringWeek.findUnique({ where: { date: dayStart(date) } });
  if (existing?.confirmedAt) return { error: "This week is confirmed. Reopen it to make changes" };

  const items = await db.offeringItem.findMany();
  const ids = fd.getAll("itemId").map(String);
  const raw = fd.getAll("amount").map(String);
  const entries: { itemId: string; amount: number; entered: string | null; localPct: number; conferencePct: number; districtPct: number }[] = [];
  for (const [i, itemId] of ids.entries()) {
    const item = items.find((x) => x.id === itemId);
    if (!item) continue;
    const typed = (raw[i] ?? "").trim();
    if (!typed) continue;
    const amount = evalAmount(typed);
    if (amount == null || amount < 0) return { error: `Check the amount for ${item.name}: “${typed}” isn't a number` };
    if (amount === 0) continue;
    if (entries.some((e) => e.itemId === itemId)) return { error: `${item.name} is listed twice` };
    entries.push({
      itemId, amount, entered: /[+\-*]/.test(typed.replace(/^-/, "")) ? typed : null,
      localPct: item.localPct, conferencePct: item.conferencePct, districtPct: item.districtPct,
    });
  }
  if (confirm && !entries.length) return { error: "Enter at least one amount before confirming" };

  const notes = String(fd.get("notes") || "").trim().slice(0, 1000) || null;
  await db.$transaction(async (tx) => {
    const week = existing
      ? await tx.offeringWeek.update({ where: { id: existing.id }, data: { notes } })
      : await tx.offeringWeek.create({ data: { date: dayStart(date), notes, preparedById: user.id } });
    // keep the split an amount was first recorded under, unless the amount changed
    const before = await tx.offeringEntry.findMany({ where: { weekId: week.id } });
    await tx.offeringEntry.deleteMany({ where: { weekId: week.id } });
    if (entries.length)
      await tx.offeringEntry.createMany({
        data: entries.map((e) => {
          const old = before.find((b) => b.itemId === e.itemId && Math.abs(b.amount - e.amount) < 0.005);
          return { ...e, weekId: week.id, ...(old ? { localPct: old.localPct, conferencePct: old.conferencePct, districtPct: old.districtPct } : {}) };
        }),
      });
    if (confirm) await tx.offeringWeek.update({ where: { id: week.id }, data: { confirmedById: user.id, confirmedAt: new Date() } });
  }, { maxWait: 10_000, timeout: 20_000 });

  revalidatePath("/offerings", "layout");
  redirect(`/offerings/${date}?saved=${confirm ? "confirmed" : "saved"}`);
}

/** Unlock a confirmed week so it can be corrected (noted on the week) */
export async function reopenWeek(fd: FormData) {
  const user = await requireUser();
  if (!canEnterOfferings(user)) return;
  const date = String(fd.get("date") || "");
  if (!isYmd(date)) return;
  const week = await db.offeringWeek.findUnique({ where: { date: dayStart(date) } });
  if (!week?.confirmedAt) return;
  const stamp = `Reopened by ${user.name} on ${new Date().toISOString().slice(0, 10)}`;
  await db.offeringWeek.update({
    where: { id: week.id },
    data: { confirmedAt: null, confirmedById: null, notes: [week.notes, stamp].filter(Boolean).join("\n") },
  });
  revalidatePath("/offerings", "layout");
}

/** Remove a week that hasn't been confirmed (e.g. entered on the wrong date) */
export async function deleteWeek(fd: FormData) {
  const user = await requireUser();
  if (!canEnterOfferings(user)) return;
  const date = String(fd.get("date") || "");
  if (!isYmd(date)) return;
  const week = await db.offeringWeek.findUnique({ where: { date: dayStart(date) } });
  if (!week || week.confirmedAt) return;
  await db.offeringWeek.delete({ where: { id: week.id } });
  revalidatePath("/offerings", "layout");
  redirect(`/offerings?month=${date.slice(0, 7)}`);
}
