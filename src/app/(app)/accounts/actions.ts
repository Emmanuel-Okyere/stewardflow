"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { ENTRY_KINDS } from "@/lib/accounts";
import { canEnterOfferings, evalAmount, isYmd, dayStart, todayYmd } from "@/lib/offerings";

type R = { error?: string; ok?: string } | null;
const num = (v: FormDataEntryValue | null) => evalAmount(String(v ?? "").replace(/,/g, ""));

/** Balance brought forward into a year (entered the first time; later years carry it forward) */
export async function saveOpening(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  if (!canEnterOfferings(user)) return { error: "Only the treasury can set the opening balance" };
  const accountId = String(fd.get("accountId") || "");
  const year = Number(fd.get("year"));
  if (!accountId || !Number.isInteger(year)) return { error: "Choose the account and year" };
  if (fd.get("intent") === "carry") {
    await db.accountYear.deleteMany({ where: { accountId, year } });
    revalidatePath("/accounts");
    return { ok: "The balance is now carried forward from last year" };
  }
  const amount = num(fd.get("broughtForward"));
  if (amount === null || Number.isNaN(amount)) return { error: "Enter the balance brought forward, e.g. 2,582.90" };
  // on the Main account: how much of it is still owed to District and Conference
  const parts: Record<string, number> = {};
  for (const name of ["District", "Conference"]) {
    const raw = String(fd.get(`part_${name}`) ?? "").trim();
    const n = raw ? num(raw) : 0;
    if (n === null || Number.isNaN(n) || n < 0) return { error: `Check the amount for ${name}` };
    parts[name] = n;
  }
  const note = String(fd.get("note") || "").trim() || null;
  const data = { broughtForward: amount, parts, note, setById: user.id };
  await db.accountYear.upsert({ where: { accountId_year: { accountId, year } }, create: { accountId, year, ...data }, update: data });
  revalidatePath("/accounts");
  return { ok: "Balance brought forward saved" };
}

/** Interest generated, a deposit, bank charges or an adjustment */
export async function addEntry(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  if (!canEnterOfferings(user)) return { error: "Only the treasury can record this" };
  const accountId = String(fd.get("accountId") || "");
  const kind = String(fd.get("kind") || "");
  const date = String(fd.get("date") || "");
  if (!accountId || !ENTRY_KINDS[kind]) return { error: "Choose what this is" };
  if (!isYmd(date)) return { error: "Choose the date" };
  if (date > todayYmd()) return { error: "The date can't be in the future" };
  const amount = num(fd.get("amount"));
  if (amount === null || Number.isNaN(amount) || amount === 0) return { error: "Enter the amount" };
  if (kind !== "ADJUSTMENT" && amount < 0) return { error: "Enter the amount without a minus sign" };
  const note = String(fd.get("note") || "").trim() || null;
  if (kind === "ADJUSTMENT" && !note) return { error: "Say what the adjustment is for" };
  await db.accountEntry.create({ data: { accountId, kind, date: dayStart(date), amount, note, createdById: user.id } });
  revalidatePath("/accounts");
  return { ok: `${ENTRY_KINDS[kind]!.label} recorded` };
}

export async function deleteEntry(fd: FormData) {
  const user = await requireUser();
  if (!canEnterOfferings(user)) return;
  await db.accountEntry.delete({ where: { id: String(fd.get("id") || "") } }).catch(() => null);
  revalidatePath("/accounts");
}

/** Each department's balance brought forward on an account (Auxiliary), plus the part not tied to a department */
export async function saveDeptOpenings(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  if (!canEnterOfferings(user)) return { error: "Only the treasury can set opening balances" };
  const accountId = String(fd.get("accountId") || "");
  const year = Number(fd.get("year"));
  if (!accountId || !Number.isInteger(year)) return { error: "Choose the account and year" };
  if (fd.get("intent") === "carry") {
    await db.$transaction([
      db.accountDeptOpening.deleteMany({ where: { accountId, year } }),
      db.accountYear.deleteMany({ where: { accountId, year } }),
    ]);
    revalidatePath("/accounts");
    return { ok: "Balances are now carried forward from last year" };
  }
  const rows: { departmentId: string; amount: number }[] = [];
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("open_")) continue;
    const raw = String(v).trim();
    if (!raw) continue;
    const amount = num(raw);
    if (amount === null || Number.isNaN(amount)) return { error: `Check the amount "${raw}"` };
    if (amount !== 0) rows.push({ departmentId: k.slice(5), amount });
  }
  const generalRaw = String(fd.get("general") || "").trim();
  const general = generalRaw ? num(generalRaw) : 0;
  if (general === null || Number.isNaN(general)) return { error: `Check the amount "${generalRaw}"` };
  if (!rows.length && !general) return { error: "Enter at least one balance brought forward" };
  const note = String(fd.get("note") || "").trim() || null;
  await db.$transaction([
    db.accountDeptOpening.deleteMany({ where: { accountId, year } }),
    db.accountDeptOpening.createMany({ data: rows.map((r) => ({ accountId, year, ...r })) }),
    db.accountYear.upsert({
      where: { accountId_year: { accountId, year } },
      create: { accountId, year, broughtForward: general, note, setById: user.id },
      update: { broughtForward: general, note, setById: user.id },
    }),
  ]);
  revalidatePath("/accounts");
  return { ok: "Balances brought forward saved" };
}

/** The balance shown on the bank statement on a date */
export async function addBankCheck(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  if (!canEnterOfferings(user)) return { error: "Only the treasury can record this" };
  const accountId = String(fd.get("accountId") || "");
  const date = String(fd.get("date") || "");
  if (!accountId) return { error: "Choose the account" };
  if (!isYmd(date)) return { error: "Choose the statement date" };
  if (date > todayYmd()) return { error: "The date can't be in the future" };
  const amount = num(fd.get("amount"));
  if (amount === null || Number.isNaN(amount)) return { error: "Enter the balance on the statement" };
  const note = String(fd.get("note") || "").trim() || null;
  await db.accountBankCheck.create({ data: { accountId, date: dayStart(date), amount, note, createdById: user.id } });
  revalidatePath("/accounts");
  return { ok: "Bank balance recorded" };
}

export async function deleteBankCheck(fd: FormData) {
  const user = await requireUser();
  if (!canEnterOfferings(user)) return;
  await db.accountBankCheck.delete({ where: { id: String(fd.get("id") || "") } }).catch(() => null);
  revalidatePath("/accounts");
}

/** Brought forward for a fund account; SSF also has a Needy part (stored alongside) */
export async function saveFundOpening(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  if (!canEnterOfferings(user)) return { error: "Only the treasury can set opening balances" };
  const accountId = String(fd.get("accountId") || "");
  const year = Number(fd.get("year"));
  if (!accountId || !Number.isInteger(year)) return { error: "Choose the account and year" };
  if (fd.get("intent") === "carry") {
    await db.accountYear.deleteMany({ where: { accountId, year } });
    revalidatePath("/accounts");
    return { ok: "Balances are now carried forward from last year" };
  }
  const main = num(fd.get("main"));
  if (main === null || Number.isNaN(main)) return { error: "Enter the balance brought forward, e.g. 3,012.86" };
  const parts: Record<string, number> = {};
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("part_")) continue;
    const raw = String(v).trim();
    if (!raw) continue;
    const n = num(raw);
    if (n === null || Number.isNaN(n)) return { error: `Check the amount "${raw}"` };
    parts[k.slice(5)] = n;
  }
  const note = String(fd.get("note") || "").trim() || null;
  const data = { broughtForward: main, parts: Object.keys(parts).length ? parts : undefined, note, setById: user.id };
  await db.accountYear.upsert({ where: { accountId_year: { accountId, year } }, create: { accountId, year, ...data }, update: { ...data, parts: Object.keys(parts).length ? parts : Prisma.DbNull } });
  revalidatePath("/accounts");
  return { ok: "Balance brought forward saved" };
}
