import "server-only";
import { db } from "./db";
import type { CurrentUser } from "./auth";

/** Who can enter / see the weekly offerings */
export const canEnterOfferings = (u: CurrentUser) => u.canFinance;
export const canViewOfferings = (u: CurrentUser) => u.canFinance || u.canAudit;

import { addShares, r2, splitAmount, ZERO } from "./offering-math";
export * from "./offering-math";

/* ------------------------------------------------------------------ */
/* Dates: a service date is stored as midnight UTC of that day          */
/* ------------------------------------------------------------------ */
export const ymd = (d: Date) => d.toISOString().slice(0, 10);
export const dayStart = (s: string) => new Date(`${s}T00:00:00.000Z`);
/** Today as YYYY-MM-DD (the church's local day) */
export const todayYmd = (now = new Date()) => ymd(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
export const isYmd = (v?: string | null) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(dayStart(v).getTime());

/** Every Saturday in a month (1-12) */
export function sabbaths(year: number, month: number) {
  const out: string[] = [];
  const d = new Date(Date.UTC(year, month - 1, 1));
  while (d.getUTCMonth() === month - 1) {
    if (d.getUTCDay() === 6) out.push(ymd(d));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** The most recent Saturday (today if it is one) */
export function lastSabbath(now = new Date()) {
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 1) % 7));
  return ymd(d);
}

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/* ------------------------------------------------------------------ */
/* A month, laid out like the monthly count sheet                       */
/* ------------------------------------------------------------------ */
export async function loadMonth(year: number, month: number) {
  const from = new Date(Date.UTC(year, month - 1, 1));
  const to = new Date(Date.UTC(year, month, 1));
  const [weeks, items] = await Promise.all([
    db.offeringWeek.findMany({
      where: { date: { gte: from, lt: to } },
      orderBy: { date: "asc" },
      include: { entries: true, confirmedBy: { select: { name: true } }, preparedBy: { select: { name: true } } },
    }),
    db.offeringItem.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);

  // columns: every Sabbath of the month, plus any other date that has a record (e.g. a mid-week programme)
  const dates = [...new Set([...sabbaths(year, month), ...weeks.map((w) => ymd(w.date))])].sort();
  const byDate = new Map(weeks.map((w) => [ymd(w.date), w]));
  const columns = dates.map((d) => {
    const w = byDate.get(d) ?? null;
    const shares = (w?.entries ?? []).reduce((acc, e) => addShares(acc, splitAmount(e.amount, e)), ZERO);
    const total = r2((w?.entries ?? []).reduce((n, e) => n + e.amount, 0));
    return { date: d, week: w, total, shares };
  });

  // rows: regular items always; occasional items only if used this month
  const used = new Set(weeks.flatMap((w) => w.entries.map((e) => e.itemId)));
  const rows = items
    .filter((i) => i.kind === "REGULAR" ? i.isActive || used.has(i.id) : used.has(i.id))
    .map((item) => {
      const cells = columns.map((c) => c.week?.entries.find((e) => e.itemId === item.id) ?? null);
      const total = r2(cells.reduce((n, e) => n + (e?.amount ?? 0), 0));
      const shares = cells.reduce((acc, e) => (e ? addShares(acc, splitAmount(e.amount, e)) : acc), ZERO);
      return { item, cells, total, shares };
    });

  const shares = columns.reduce((acc, c) => addShares(acc, c.shares), ZERO);
  return {
    year, month, columns, rows,
    total: r2(columns.reduce((n, c) => n + c.total, 0)),
    shares,
    recorded: columns.filter((c) => c.week).length,
    /** show District only when some item still gives it a share, or it has money this month */
    hasDistrict: shares.district > 0 || items.some((i) => i.isActive && i.districtPct > 0),
    confirmed: columns.filter((c) => c.week?.confirmedAt).length,
  };
}

export type MonthSheet = Awaited<ReturnType<typeof loadMonth>>;

/** Month totals for a whole year (for the strip across the top) */
export async function yearTotals(year: number) {
  const weeks = await db.offeringWeek.findMany({
    where: { date: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } },
    include: { entries: true },
  });
  const months = Array.from({ length: 12 }, () => ({ total: 0, shares: ZERO }));
  for (const w of weeks) {
    const m = months[w.date.getUTCMonth()]!;
    for (const e of w.entries) {
      m.total = r2(m.total + e.amount);
      m.shares = addShares(m.shares, splitAmount(e.amount, e));
    }
  }
  return months;
}

/** Starting items for a new church (the same list the migration creates) */
export const DEFAULT_OFFERING_ITEMS: { name: string; kind: "REGULAR" | "OCCASIONAL"; localPct: number; conferencePct: number; districtPct: number }[] = [
  { name: "Tithes", kind: "REGULAR", localPct: 0, conferencePct: 100, districtPct: 0 },
  { name: "Combined Budget", kind: "REGULAR", localPct: 50, conferencePct: 40, districtPct: 10 },
  { name: "Loose Offering", kind: "REGULAR", localPct: 50, conferencePct: 40, districtPct: 10 },
  { name: "Thanksgiving", kind: "REGULAR", localPct: 50, conferencePct: 40, districtPct: 10 },
  { name: "Children Ministry", kind: "REGULAR", localPct: 100, conferencePct: 0, districtPct: 0 },
  { name: "Bible Society", kind: "OCCASIONAL", localPct: 0, conferencePct: 100, districtPct: 0 },
  { name: "Adventist Radio", kind: "OCCASIONAL", localPct: 0, conferencePct: 100, districtPct: 0 },
  { name: "Annual Thanksgiving", kind: "OCCASIONAL", localPct: 70, conferencePct: 20, districtPct: 10 },
  ...["10 days fasting & prayers", "All Night", "Deacon", "Secretariat", "Donation", "Covenant", "Lord's Supper offering",
    "Youth Week of Prayer", "Appeal for support", "Health", "Silver Collection", "21 Days of Prayer", "Funeral", "Pastor's Appreciation",
  ].map((name) => ({ name, kind: "OCCASIONAL" as const, localPct: 100, conferencePct: 0, districtPct: 0 })),
];

/**
 * Offerings a department records itself (e.g. Children's Ministries, Deacons): its income records for this day,
 * per linked offering item. Used to pre-fill the week and to show where a figure came from.
 * A record counts on its "Date received", or the day it was submitted when that's empty.
 * Confirmed records count what the treasury received; others count what was declared.
 */
export type DeptIncome = {
  department: string;
  total: number;
  records: { id: string; refNo: string; title: string; amount: number; confirmed: boolean }[];
};

export async function departmentIncomeFor(date: string): Promise<Record<string, DeptIncome>> {
  const items = await db.offeringItem.findMany({
    where: { departmentId: { not: null } },
    select: { id: true, departmentId: true, department: { select: { name: true } } },
  });
  if (!items.length) return {};
  const day = dayStart(date);
  const next = new Date(day.getTime() + 86_400_000);
  const records = await db.request.findMany({
    where: {
      type: { category: "INCOME" },
      departmentId: { in: items.map((i) => i.departmentId!) },
      status: { in: ["PENDING", "APPROVED"] },
      // the day it came in: "Date received", else the treasury's receipt date, else the day it was submitted
      OR: [
        { neededBy: { gte: day, lt: next } },
        { neededBy: null, settleDate: { gte: day, lt: next } },
        { neededBy: null, settleDate: null, submittedAt: { gte: day, lt: next } },
      ],
    },
    select: { id: true, refNo: true, title: true, amount: true, settleAmount: true, settledAt: true, status: true, departmentId: true },
    orderBy: { refNo: "asc" },
  });
  const out: Record<string, DeptIncome> = {};
  for (const item of items) {
    const mine = records.filter((r) => r.departmentId === item.departmentId);
    const list = mine.map((r) => {
      const confirmed = r.status === "APPROVED" && !!r.settledAt;
      return { id: r.id, refNo: r.refNo, title: r.title, amount: confirmed ? r.settleAmount ?? r.amount : r.amount, confirmed };
    });
    out[item.id] = { department: item.department!.name, total: r2(list.reduce((n, x) => n + x.amount, 0)), records: list };
  }
  return out;
}

/**
 * Rows of one income column (Local / Conference / District), laid out like the count sheet:
 * shared offerings one by one, and, for Local, everything kept 100% locally grouped as "Others"
 * (Children Ministry, All Night, Deacon…), placed after the regular offerings as on the sheet.
 */
export function incomeRows(sheet: MonthSheet, share: "local" | "conference" | "district") {
  const key = { local: "localPct", conference: "conferencePct", district: "districtPct" } as const;
  const rows = sheet.rows
    .map((r) => ({
      id: r.item.id,
      name: r.item.name,
      kind: r.item.kind,
      pct: r.cells.find((e) => e)?.[key[share]] ?? r.item[key[share]],
      cells: r.cells.map((e) => (e ? splitAmount(e.amount, e)[share] : 0)),
      total: r.shares[share],
    }))
    .filter((r) => r.total);
  if (share !== "local") return { rows, others: null };

  const othersItems = rows.filter((r) => r.pct === 100);
  const shared = rows.filter((r) => r.pct !== 100);
  const others = othersItems.length
    ? {
        name: "Others",
        items: othersItems,
        cells: sheet.columns.map((_, i) => r2(othersItems.reduce((n, r) => n + r.cells[i]!, 0))),
        total: r2(othersItems.reduce((n, r) => n + r.total, 0)),
      }
    : null;
  return {
    // regular shared offerings, then Others, then occasional shared ones (e.g. Annual Thanksgiving 70%)
    rows: [...shared.filter((r) => r.kind === "REGULAR"), ...(others ? [{ id: "others", name: "Others", kind: "OTHERS", pct: 100, cells: others.cells, total: others.total }] : []), ...shared.filter((r) => r.kind !== "REGULAR")],
    others,
  };
}
