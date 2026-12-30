import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { requestDocs, type Thresholds } from "./documents";

/* ------------------------------------------------------------------ */
/* Filters (shared by the Audit page, the print pack and the download) */
/* ------------------------------------------------------------------ */
export type AuditFilters = {
  from: string; // yyyy-mm-dd
  to: string;
  basis: "submitted" | "approved" | "paid";
  status: string; // "" = everything except drafts
  kind: "" | "EXPENSE" | "INCOME";
  type: string;
  dept: string;
  account: string;
};

export const BASIS_LABEL: Record<AuditFilters["basis"], string> = {
  submitted: "Date submitted",
  approved: "Date approved",
  paid: "Date paid / received",
};

export const STATUS_OPTIONS: [string, string][] = [
  ["", "All (except drafts)"],
  ["APPROVED", "Approved"],
  ["PAID", "Approved and paid"],
  ["UNPAID", "Approved, not yet paid"],
  ["PENDING", "In review"],
  ["RETURNED", "Returned"],
  ["REJECTED", "Declined"],
  ["CANCELLED", "Cancelled"],
];

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// years before 2000 are half-typed ones, e.g. 0002
const isYmd = (v?: string) => !!v && /^2\d{3}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(v).getTime());

export function parseFilters(sp: Record<string, string | undefined>): AuditFilters {
  const now = new Date();
  const a = isYmd(sp.from) ? sp.from! : `${now.getFullYear()}-01-01`;
  const b = isYmd(sp.to) ? sp.to! : ymd(now);
  const basis = (["submitted", "approved", "paid"] as const).find((x) => x === sp.basis) ?? "submitted";
  return {
    from: a <= b ? a : b,
    to: a <= b ? b : a,
    basis,
    status: STATUS_OPTIONS.some(([v]) => v === sp.status) ? sp.status! : "",
    kind: sp.kind === "EXPENSE" || sp.kind === "INCOME" ? sp.kind : "",
    type: sp.type ?? "",
    dept: sp.dept ?? "",
    account: sp.account ?? "",
  };
}

/** The filters as a query string (to carry them to the print pack and the download) */
export function filterQuery(f: AuditFilters, extra: Record<string, string> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...extra })) if (v) q.set(k, v);
  return q.toString();
}

/** Quick ranges shown above the filters */
export function presets(today = new Date()) {
  const y = today.getFullYear();
  const m = today.getMonth();
  const q = Math.floor(m / 3);
  const end = (yy: number, mm: number) => ymd(new Date(yy, mm + 1, 0));
  const lastMonth = new Date(y, m - 1, 1);
  const lastQ = q === 0 ? { y: y - 1, q: 3 } : { y, q: q - 1 };
  return [
    { label: "This month", from: ymd(new Date(y, m, 1)), to: ymd(today) },
    { label: "Last month", from: ymd(lastMonth), to: end(lastMonth.getFullYear(), lastMonth.getMonth()) },
    { label: `Q${q + 1} ${y}`, from: ymd(new Date(y, q * 3, 1)), to: ymd(today) },
    { label: `Q${lastQ.q + 1} ${lastQ.y}`, from: ymd(new Date(lastQ.y, lastQ.q * 3, 1)), to: end(lastQ.y, lastQ.q * 3 + 2) },
    { label: `${y} so far`, from: `${y}-01-01`, to: ymd(today) },
    { label: `${y - 1}`, from: `${y - 1}-01-01`, to: `${y - 1}-12-31` },
  ];
}

export function auditWhere(f: AuditFilters): Prisma.RequestWhereInput {
  const range = { gte: new Date(`${f.from}T00:00:00`), lt: new Date(new Date(`${f.to}T00:00:00`).getTime() + 86_400_000) };
  const field = f.basis === "approved" ? "completedAt" : f.basis === "paid" ? "settleDate" : "submittedAt";
  const status: Prisma.RequestWhereInput =
    f.status === "PAID" ? { status: "APPROVED", settleMethod: { not: null } }
    : f.status === "UNPAID" ? { status: "APPROVED", settleMethod: null, type: { category: "EXPENSE" } }
    : f.status ? { status: f.status }
    : { status: { not: "DRAFT" } };
  return {
    AND: [
      { [field]: range },
      status,
      f.kind ? { type: { category: f.kind } } : {},
      f.type ? { type: { key: f.type } } : {},
      // a department's own requests, plus spending done for it by another (e.g. Administration)
      f.dept ? { OR: [{ departmentId: f.dept }, { forDepartmentId: f.dept }] } : {},
      // includes payments where the account carried only part of the amount
      f.account ? { OR: [{ settleAccountId: f.account }, { splits: { some: { accountId: f.account } } }] } : {},
    ],
  };
}

const include = {
  type: true,
  department: true,
  requester: true,
  lineItems: { orderBy: { sortOrder: "asc" } },
  approvals: { orderBy: { order: "asc" }, include: { actedBy: true } },
  attachments: true,
  settleAccount: true,
  forDepartment: true,
  splits: { include: { account: true }, orderBy: { amount: "desc" } },
} satisfies Prisma.RequestInclude;

export type AuditRequest = Prisma.RequestGetPayload<{ include: typeof include }>;

export async function loadAuditRequests(f: AuditFilters) {
  const field = f.basis === "approved" ? "completedAt" : f.basis === "paid" ? "settleDate" : "submittedAt";
  return db.request.findMany({ where: auditWhere(f), include, orderBy: [{ [field]: "asc" }, { refNo: "asc" }] });
}

/** The date a request is listed under, for the chosen basis */
export const basisDate = (r: { submittedAt: Date | null; completedAt: Date | null; settleDate: Date | null }, b: AuditFilters["basis"]) =>
  b === "approved" ? r.completedAt : b === "paid" ? r.settleDate : r.submittedAt;

/* ------------------------------------------------------------------ */
/* Totals                                                               */
/* ------------------------------------------------------------------ */
export function auditTotals(rows: AuditRequest[]) {
  const expense = rows.filter((r) => r.type.category === "EXPENSE");
  const income = rows.filter((r) => r.type.category === "INCOME");
  const approvedExp = expense.filter((r) => r.status === "APPROVED");
  const paid = approvedExp.filter((r) => r.settleMethod);
  const received = income.filter((r) => r.status === "APPROVED");
  const sum = (list: AuditRequest[], pick: (r: AuditRequest) => number) => list.reduce((s, r) => s + pick(r), 0);

  const group = (key: (r: AuditRequest) => string) => {
    const m = new Map<string, { count: number; expense: number; income: number }>();
    for (const r of rows.filter((x) => x.status === "APPROVED")) {
      const g = m.get(key(r)) ?? { count: 0, expense: 0, income: 0 };
      g.count++;
      if (r.type.category === "EXPENSE") g.expense += r.amount;
      if (r.type.category === "INCOME") g.income += r.settleAmount ?? r.amount;
      m.set(key(r), g);
    }
    return [...m.entries()].sort((a, b) => b[1].expense + b[1].income - (a[1].expense + a[1].income));
  };
  const methods = new Map<string, number>();
  for (const r of [...paid, ...received]) methods.set(r.settleMethod ?? "Not recorded", (methods.get(r.settleMethod ?? "Not recorded") ?? 0) + (r.settleAmount ?? r.amount));
  // money out and in per church account
  const accounts = new Map<string, { out: number; in: number }>();
  for (const r of [...paid, ...received]) {
    // a payment split across accounts counts each account's own share
    const parts = r.splits.length
      ? r.splits.map((x) => [x.account.name, x.amount] as const)
      : [[r.settleAccount?.name ?? "No account recorded", r.settleAmount ?? r.amount] as const];
    for (const [k, amt] of parts) {
      const a = accounts.get(k) ?? { out: 0, in: 0 };
      if (r.type.category === "INCOME") a.in += amt;
      else a.out += amt;
      accounts.set(k, a);
    }
  }

  return {
    count: rows.length,
    approved: approvedExp.length + received.length,
    approvedExpense: sum(approvedExp, (r) => r.amount),
    paid: sum(paid, (r) => r.settleAmount ?? r.amount),
    paidCount: paid.length,
    income: sum(received, (r) => r.settleAmount ?? r.amount),
    incomeCount: received.length,
    inReview: rows.filter((r) => r.status === "PENDING").length,
    byDepartment: group((r) => r.department.name),
    byType: group((r) => r.type.name),
    byMethod: [...methods.entries()].sort((a, b) => b[1] - a[1]),
    byAccount: [...accounts.entries()].sort((a, b) => b[1].out + b[1].in - (a[1].out + a[1].in)),
  };
}

/* ------------------------------------------------------------------ */
/* Checks: things an auditor would want to look at                      */
/* ------------------------------------------------------------------ */
export type Check = {
  key: string;
  title: string;
  why: string;
  level: "high" | "medium" | "info";
  items: { id: string | null; ref: string; note: string }[];
};

const DAY = 86_400_000;

export async function auditChecks(rows: AuditRequest[], f: AuditFilters, t: Thresholds, money: (n: number) => string): Promise<Check[]> {
  const checks: Check[] = [];
  const add = (c: Omit<Check, "items">, items: Check["items"]) => checks.push({ ...c, items });

  add(
    { key: "unpaid", title: "Approved but no payment recorded", why: "Money may have been paid without the cheque or transaction being recorded, or it is still owed.", level: "medium" },
    rows.filter((r) => r.type.category === "EXPENSE" && r.status === "APPROVED" && !r.settleMethod)
      .map((r) => ({ id: r.id, ref: r.refNo, note: `${money(r.amount)} · approved ${r.completedAt ? Math.round((Date.now() - r.completedAt.getTime()) / DAY) : "?"} days ago` })),
  );
  add(
    { key: "income-diff", title: "Income received differs from what was declared", why: "The treasury counted a different amount from what was recorded by the department.", level: "high" },
    rows.filter((r) => r.type.category === "INCOME" && r.settleAmount != null && Math.abs(r.settleAmount - r.amount) >= 0.01)
      .map((r) => ({ id: r.id, ref: r.refNo, note: `declared ${money(r.amount)}, received ${money(r.settleAmount!)} (${r.settleAmount! > r.amount ? "+" : "−"}${money(Math.abs(r.settleAmount! - r.amount))})` })),
  );
  add(
    { key: "no-docs", title: "Approved expenses with no supporting documents", why: "No receipt, invoice or quotation was attached. Payments the treasurer marked as not needing a receipt are left out.", level: "medium" },
    rows.filter((r) => r.type.category === "EXPENSE" && r.status === "APPROVED" && r.needsReceipt !== false && !r.attachments.some((a) => a.kind !== "SIGNED"))
      .map((r) => ({ id: r.id, ref: r.refNo, note: `${money(r.amount)} · ${r.title}` })),
  );
  add(
    { key: "large-cash", title: `Cash payments of ${money(t.sdaThreshold)} or more`, why: "Large amounts are normally paid by cheque or transfer so there is a bank record.", level: "medium" },
    rows.filter((r) => r.type.category === "EXPENSE" && r.settleMethod === "Cash" && (r.settleAmount ?? r.amount) >= t.sdaThreshold)
      .map((r) => ({ id: r.id, ref: r.refNo, note: `${money(r.settleAmount ?? r.amount)} paid in cash` })),
  );
  add(
    { key: "same-approver", title: "One person approved more than one step", why: "The same person signed off twice, so there was no independent check.", level: "high" },
    rows.flatMap((r) => {
      const seen = new Map<string, string[]>();
      for (const a of r.approvals.filter((x) => x.status === "APPROVED" && x.actedById)) seen.set(a.actedBy!.name, [...(seen.get(a.actedBy!.name) ?? []), a.name]);
      return [...seen.entries()].filter(([, steps]) => steps.length > 1).map(([name, steps]) => ({ id: r.id, ref: r.refNo, note: `${name}: ${steps.join(" and ")}` }));
    }),
  );
  const outside = rows.filter((r) => r.ackVia);
  const HOW: Record<string, string> = { HERE: "signed in person", LINK: "signed by link", PAPER: "signed on paper" };
  add(
    { key: "outside", title: "Money received by someone without an account", why: "Signed for by a person outside the system. Their number is listed so a few can be called to check.", level: "info" },
    outside.map((r) => ({ id: r.id, ref: r.refNo, note: `${money(r.settleAmount ?? r.amount)} · ${r.ackName}, ${r.ackPhone} · ${HOW[r.ackVia!]}, ${r.ackVia === "LINK" ? "sent" : "witnessed"} by ${r.ackWitness}` })),
  );
  // the same number under another name, on any request (not only the ones filtered)
  const samePhone = outside.length
    ? await db.request.findMany({ where: { ackPhone: { in: outside.map((r) => r.ackPhone!) }, ackAt: { not: null } }, select: { ackPhone: true, ackName: true } })
    : [];
  const key = (n: string | null) => (n ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  add(
    { key: "outside-phone", title: "One phone number used by different receivers", why: "Two people signed for money with the same number. It may be shared, or one person using several names.", level: "high" },
    outside.flatMap((r) => {
      const others = new Map(samePhone.filter((x) => x.ackPhone === r.ackPhone && key(x.ackName) !== key(r.ackName)).map((x) => [key(x.ackName), x.ackName]));
      return others.size ? [{ id: r.id, ref: r.refNo, note: `${r.ackPhone}: ${r.ackName}, also ${[...others.values()].join(", ")}` }] : [];
    }),
  );
  const edits = rows.length
    ? await db.activity.findMany({
        where: { requestId: { in: rows.map((r) => r.id) }, action: "PAYMENT_EDITED" },
        include: { user: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      })
    : [];
  const refOf = new Map(rows.map((r) => [r.id, r.refNo]));
  add(
    { key: "payment-edited", title: "Payment details changed after they were recorded", why: "Each change, who made it and the reason are in the request's history. Confirm against the bank or cash book.", level: "medium" },
    edits.map((e) => ({ id: e.requestId, ref: refOf.get(e.requestId) ?? "", note: `${e.user?.name ?? "Someone"}, ${e.createdAt.toISOString().slice(0, 10)}: ${e.note ?? ""}` })),
  );
  add(
    { key: "slow", title: "Took more than two weeks to approve", why: "Long delays can mean money was spent before approval.", level: "info" },
    rows.filter((r) => r.submittedAt && r.completedAt && r.completedAt.getTime() - r.submittedAt.getTime() > 14 * DAY)
      .map((r) => ({ id: r.id, ref: r.refNo, note: `${Math.round((r.completedAt!.getTime() - r.submittedAt!.getTime()) / DAY)} days` })),
  );

  // Gaps in voucher / certificate numbers for the years in range (across the whole series, not just this filter)
  const years: number[] = [];
  for (let y = Number(f.from.slice(0, 4)); y <= Number(f.to.slice(0, 4)); y++) years.push(y);
  const issued = await db.request.findMany({
    where: { OR: years.flatMap((y) => [{ docNo: { contains: `-${y}-` } }, { certNo: { contains: `-${y}-` } }]) },
    select: { docNo: true, certNo: true },
  });
  const series = new Map<string, Set<number>>();
  for (const no of issued.flatMap((r) => [r.docNo, r.certNo]).filter(Boolean) as string[]) {
    const m = /^([A-Z]+)-(\d{4})-(\d+)$/.exec(no);
    if (!m) continue;
    const key = `${m[1]}-${m[2]}`;
    series.set(key, (series.get(key) ?? new Set()).add(Number(m[3])));
  }
  const gaps: Check["items"] = [];
  for (const [key, nums] of series) {
    const max = Math.max(...nums);
    for (let i = 1; i < max; i++) if (!nums.has(i)) gaps.push({ id: null, ref: `${key}-${String(i).padStart(4, "0")}`, note: "number not found on any request" });
  }
  add({ key: "gaps", title: "Missing voucher or certificate numbers", why: "Numbers are issued in order; a missing one should be explained (e.g. a spoilt or cancelled form).", level: "high" }, gaps);

  // forms that should exist on approved expenses but don't
  add(
    { key: "no-number", title: "Approved expenses without a voucher number", why: "Approved before numbering was switched on, or numbering failed.", level: "info" },
    rows.filter((r) => r.type.category === "EXPENSE" && r.status === "APPROVED" && requestDocs(r, t).some((k) => k === "VOUCHER" || k === "SDA") && !r.docNo)
      .map((r) => ({ id: r.id, ref: r.refNo, note: money(r.amount) })),
  );

  return checks;
}
