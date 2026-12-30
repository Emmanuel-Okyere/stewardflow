import "server-only";
import type { Prisma } from "@prisma/client";
import { db, icontains } from "./db";
import { date } from "./format";
import { auditWhere } from "./audit";

/**
 * Expense and income reports ("day books") on the Requests page: what was raised or recorded in a period,
 * where the money stands, and every item listed day by day.
 */
export type BookKind = "expense" | "income";

export type BookFilters = {
  kind: BookKind;
  from: string;
  to: string;
  /** which date places an item in the period */
  basis: "submitted" | "approved" | "paid";
  status: string;
  dept: string;
  account: string;
  method: string;
  type: string;
  q: string;
};

export const BOOK = {
  expense: {
    title: "Expense report",
    noun: ["expense request", "expense requests"] as const,
    basis: { submitted: "Date raised", approved: "Date approved", paid: "Date paid" },
    status: [
      ["", "All (except drafts)"], ["PENDING", "Awaiting approval"], ["UNPAID", "Approved, not yet paid"], ["PAID", "Paid"],
      ["APPROVED", "Approved (paid or not)"], ["RETURNED", "Returned"], ["REJECTED", "Declined"], ["CANCELLED", "Cancelled"],
    ] as [string, string][],
  },
  income: {
    title: "Income report",
    noun: ["income record", "income records"] as const,
    basis: { submitted: "Date recorded", approved: "Date confirmed", paid: "Date received" },
    status: [
      ["", "All (except drafts)"], ["PENDING", "Awaiting confirmation"], ["APPROVED", "Received"],
      ["RETURNED", "Returned"], ["REJECTED", "Declined"], ["CANCELLED", "Cancelled"],
    ] as [string, string][],
  },
} as const;

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// years before 2000 are half-typed ones, e.g. 0002
const isYmd = (v?: string) => !!v && /^2\d{3}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(v).getTime());

export function parseBook(sp: Record<string, string | undefined>, kind: BookKind): BookFilters {
  const today = ymd(new Date());
  const from = isYmd(sp.from) ? sp.from! : today;
  const to = isYmd(sp.to) ? sp.to! : isYmd(sp.from) ? sp.from! : today;
  return {
    kind,
    from: from <= to ? from : to,
    to: from <= to ? to : from,
    basis: (["submitted", "approved", "paid"] as const).find((b) => b === sp.basis) ?? "submitted",
    status: BOOK[kind].status.some(([v]) => v === sp.status) ? sp.status! : "",
    dept: sp.dept ?? "",
    account: sp.account ?? "",
    method: sp.method ?? "",
    type: sp.type ?? "",
    q: (sp.q ?? "").trim().slice(0, 80),
  };
}

/** How the chosen dates read on the date button */
export function datesLabel(from: string, to: string, periods: { label: string; from: string; to: string }[], by = "") {
  const p = periods.find((x) => x.from === from && x.to === to)?.label;
  const text = p ?? (from && to ? (from === to ? date(from) : `${date(from)} – ${date(to)}`) : from ? `From ${date(from)}` : `Until ${date(to)}`);
  return by && (from || to) ? `${by}: ${text}` : text;
}

/** Optional dates for the All / My requests lists: either end can be left open, and none means all time */
export function parseDates(sp: Record<string, string | undefined>) {
  const a = isYmd(sp.from) ? sp.from! : "";
  const b = isYmd(sp.to) ? sp.to! : "";
  const [from, to] = a && b && a > b ? [b, a] : [a, b];
  return { from, to, basis: (["approved", "paid"] as const).find((x) => x === sp.basis) ?? ("submitted" as const) };
}

export function datesWhere({ from, to, basis }: ReturnType<typeof parseDates>): Prisma.RequestWhereInput {
  if (!from && !to) return {};
  const range = {
    ...(from ? { gte: new Date(`${from}T00:00:00`) } : {}),
    ...(to ? { lt: new Date(new Date(`${to}T00:00:00`).getTime() + 86_400_000) } : {}),
  };
  if (basis === "approved") return { status: "APPROVED", completedAt: range };
  if (basis === "paid") return { settleDate: range };
  // drafts haven't been submitted, so they go by the day they were started
  return { OR: [{ submittedAt: range }, { submittedAt: null, createdAt: range }] };
}

/** Query string for the same report (kind travels as `view` on the Requests page) */
export function bookQuery(f: BookFilters, extra: Partial<BookFilters> = {}) {
  const q = new URLSearchParams();
  q.set("view", f.kind === "expense" ? "expenses" : "income");
  for (const [k, v] of Object.entries({ ...f, ...extra })) if (v && k !== "kind") q.set(k, String(v));
  return q.toString();
}

export function bookPeriods(now = new Date()) {
  const d = (y: number, m: number, day: number) => ymd(new Date(y, m, day));
  const y = now.getFullYear(), m = now.getMonth(), day = now.getDate();
  const dow = (now.getDay() + 6) % 7; // Monday = 0
  const today = ymd(now);
  return [
    { label: "Today", from: today, to: today },
    { label: "Yesterday", from: d(y, m, day - 1), to: d(y, m, day - 1) },
    { label: "This week", from: d(y, m, day - dow), to: today },
    { label: "Last 7 days", from: d(y, m, day - 6), to: today },
    { label: "This month", from: d(y, m, 1), to: today },
    { label: "Last month", from: d(y, m - 1, 1), to: d(y, m, 0) },
    { label: "This year", from: `${y}-01-01`, to: today },
  ];
}

const select = {
  id: true, refNo: true, title: true, status: true, amount: true, currency: true, payee: true,
  submittedAt: true, completedAt: true, createdAt: true,
  docNo: true, certNo: true,
  settleMethod: true, settleRef: true, settleAmount: true, settleDate: true, settleParty: true, settledAt: true,
  type: { select: { name: true, category: true, color: true } },
  department: { select: { id: true, name: true } },
  requester: { select: { name: true } },
  settleAccount: { select: { id: true, name: true } },
  forDepartment: { select: { id: true, name: true } },
  splits: { select: { accountId: true, amount: true, account: { select: { name: true } } }, orderBy: { amount: "desc" } },
  _count: { select: { attachments: true } },
} satisfies Prisma.RequestSelect;
export type BookRow = Prisma.RequestGetPayload<{ select: typeof select }>;

export const bookDate = (r: BookRow, basis: BookFilters["basis"]) =>
  basis === "approved" ? r.completedAt : basis === "paid" ? r.settleDate : r.submittedAt;

export async function loadBook(f: BookFilters) {
  const where: Prisma.RequestWhereInput = {
    AND: [
      auditWhere({ from: f.from, to: f.to, basis: f.basis, status: f.status, kind: f.kind === "expense" ? "EXPENSE" : "INCOME", type: f.type, dept: f.dept, account: f.account }),
      f.method ? { settleMethod: f.method } : {},
      f.q ? { OR: [{ title: icontains(f.q) }, { refNo: icontains(f.q) }, { payee: icontains(f.q) }, { requester: { name: icontains(f.q) } }, { settleRef: icontains(f.q) }] } : {},
    ],
  };
  const field = f.basis === "approved" ? "completedAt" : f.basis === "paid" ? "settleDate" : "submittedAt";
  return db.request.findMany({ where, select, orderBy: [{ [field]: "asc" }, { refNo: "asc" }] });
}

/** Where each item stands, for the bar and the summary */
export function stage(r: BookRow, kind: BookKind): "done" | "owed" | "review" | "back" | "closed" {
  if (r.status === "APPROVED") return kind === "income" || r.settledAt ? "done" : "owed";
  if (r.status === "PENDING") return "review";
  if (r.status === "RETURNED") return "back";
  return "closed"; // declined or cancelled
}

export const STAGES = {
  expense: { done: "Paid", owed: "Approved, not paid", review: "Awaiting approval", back: "Returned", closed: "Declined / cancelled" },
  income: { done: "Received", owed: "", review: "Awaiting confirmation", back: "Returned", closed: "Declined / cancelled" },
} as const;

/** Money moved for an item: the full amount, or only the chosen account's share when filtering by account */
export function moved(r: BookRow, f: Pick<BookFilters, "account">) {
  const full = r.settleAmount ?? r.amount;
  if (!f.account || !r.splits.length) return full;
  return r.splits.filter((x) => x.accountId === f.account).reduce((n, x) => n + x.amount, 0);
}

export function summarize(rows: BookRow[], f: BookFilters) {
  const sum = (list: BookRow[], pick: (r: BookRow) => number = (r) => r.amount) => list.reduce((s, r) => s + pick(r), 0);
  const by = (key: (r: BookRow) => string | null) => {
    const m = new Map<string, { count: number; amount: number }>();
    for (const r of rows) {
      const k = key(r);
      if (!k) continue;
      const g = m.get(k) ?? { count: 0, amount: 0 };
      g.count++;
      g.amount += r.settledAt ? r.settleAmount ?? r.amount : r.amount;
      m.set(k, g);
    }
    return [...m.entries()].sort((a, b) => b[1].amount - a[1].amount);
  };
  const stages = (["done", "owed", "review", "back", "closed"] as const).map((s) => {
    const list = rows.filter((r) => stage(r, f.kind) === s);
    return { key: s, count: list.length, amount: sum(list, (r) => (s === "done" ? moved(r, f) : r.amount)) };
  });
  const done = rows.filter((r) => stage(r, f.kind) === "done");
  // day by day, in date order
  const days = new Map<string, BookRow[]>();
  for (const r of rows) {
    const d = bookDate(r, f.basis);
    const k = d ? ymd(d) : "No date";
    days.set(k, [...(days.get(k) ?? []), r]);
  }
  return {
    count: rows.length,
    amount: sum(rows),
    done: { count: done.length, amount: sum(done, (r) => moved(r, f)) },
    stages,
    /** income only: counted minus declared, over everything confirmed */
    variance: f.kind === "income" ? sum(done, (r) => (r.settleAmount ?? r.amount) - r.amount) : 0,
    // Administration's spending counts under the department it was for
    byDepartment: by((r) => (r.forDepartment ? `${r.forDepartment.name}` : r.department.name)),
    byAccount: byAccount(rows, f),
    byMethod: by((r) => r.settleMethod),
    days: [...days.entries()].map(([day, list]) => ({ day, rows: list, amount: sum(list), count: list.length })),
  };
}

export type BookSummary = ReturnType<typeof summarize>;

/** Paid out / received per account, using each account's share of split payments */
function byAccount(rows: BookRow[], f: BookFilters) {
  const m = new Map<string, { count: number; amount: number }>();
  for (const r of rows) {
    if (!r.settledAt) continue;
    const parts = r.splits.length
      ? r.splits.filter((x) => !f.account || x.accountId === f.account).map((x) => [x.account.name, x.amount] as const)
      : [[r.settleAccount?.name ?? "No account recorded", r.settleAmount ?? r.amount] as const];
    for (const [k, amt] of parts) {
      const g = m.get(k) ?? { count: 0, amount: 0 };
      g.count++;
      g.amount += amt;
      m.set(k, g);
    }
  }
  return [...m.entries()].sort((a, b) => b[1].amount - a[1].amount);
}
