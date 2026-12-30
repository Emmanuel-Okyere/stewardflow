import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { auditWhere, type AuditFilters } from "./audit";

/* ------------------------------------------------------------------ */
/* What a report can show                                               */
/* ------------------------------------------------------------------ */
export const MEASURES = {
  paid: { label: "Money paid out", short: "Paid out", money: true, basis: "paid" as const },
  received: { label: "Money received", short: "Received", money: true, basis: "paid" as const },
  approved: { label: "Approved spending", short: "Approved", money: true, basis: "approved" as const },
  net: { label: "Received minus paid out", short: "Net", money: true, basis: "paid" as const },
  count: { label: "Number of requests", short: "Requests", money: false, basis: "submitted" as const },
};
export type Measure = keyof typeof MEASURES;

export const DIMENSIONS = {
  account: "Account",
  department: "Department",
  spentFor: "Spent for department",
  type: "Request type",
  month: "Month",
  quarter: "Quarter",
  method: "Payment method",
  payee: "Paid to / brought in by",
  requester: "Raised by",
  status: "Status",
};
export type Dimension = keyof typeof DIMENSIONS;
const TIME: Dimension[] = ["month", "quarter"];

export type ReportParams = {
  measure: Measure;
  by: Dimension;
  split: Dimension | "";
  from: string;
  to: string;
  basis: AuditFilters["basis"];
  /** true when the date follows the measure (paid date for payments, approval date for approvals…) */
  autoBasis: boolean;
  account: string;
  dept: string;
  type: string;
  kind: "" | "EXPENSE" | "INCOME";
};

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// years before 2000 are half-typed ones, e.g. 0002
const isYmd = (v?: string) => !!v && /^2\d{3}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(v).getTime());

export function parseReport(sp: Record<string, string | undefined>): ReportParams {
  const measure = (sp.measure && sp.measure in MEASURES ? sp.measure : "paid") as Measure;
  const by = (sp.by && sp.by in DIMENSIONS ? sp.by : "account") as Dimension;
  const split = (sp.split && sp.split in DIMENSIONS && sp.split !== by ? sp.split : "") as Dimension | "";
  const now = new Date();
  const a = isYmd(sp.from) ? sp.from! : `${now.getFullYear()}-01-01`;
  const b = isYmd(sp.to) ? sp.to! : ymd(now);
  return {
    measure, by, split,
    from: a <= b ? a : b,
    to: a <= b ? b : a,
    // the natural date for the measure unless the person picked one
    basis: (["submitted", "approved", "paid"] as const).find((b) => b === sp.basis) ?? MEASURES[measure].basis,
    autoBasis: !(["submitted", "approved", "paid"] as const).some((b) => b === sp.basis),
    account: sp.account ?? "",
    dept: sp.dept ?? "",
    type: sp.type ?? "",
    kind: sp.kind === "EXPENSE" || sp.kind === "INCOME" ? sp.kind : "",
  };
}

export function reportQuery(p: ReportParams, extra: Partial<ReportParams> = {}) {
  const q = new URLSearchParams();
  const all = { ...p, ...extra };
  for (const [k, v] of Object.entries(all)) {
    if (k === "autoBasis" || !v) continue;
    if (k === "basis" && all.autoBasis) continue; // keep following the measure
    q.set(k, String(v));
  }
  return q.toString();
}

/** Ready-made questions people ask most */
export function templates(year = new Date().getFullYear()) {
  const yr = { from: `${year}-01-01`, to: ymd(new Date()) };
  return [
    { q: "Which accounts did payments go through, and how much?", p: { measure: "paid", by: "account", ...yr } },
    { q: "How much did each account pay out each month?", p: { measure: "paid", by: "account", split: "month", ...yr } },
    { q: "How much income went into each account?", p: { measure: "received", by: "account", ...yr } },
    { q: "Spending by the department it was for (including Administration's)", p: { measure: "paid", by: "spentFor", ...yr } },
    { q: "Spending by department, quarter by quarter", p: { measure: "approved", by: "department", split: "quarter", ...yr } },
    { q: "Who received the most money?", p: { measure: "paid", by: "payee", ...yr } },
    { q: "How were payments made (cash, cheque, MoMo)?", p: { measure: "paid", by: "method", split: "account", ...yr } },
    { q: "Income by type each month", p: { measure: "received", by: "type", split: "month", ...yr } },
    { q: "Money in and out each month", p: { measure: "net", by: "month", ...yr } },
    { q: "How many requests each department raised", p: { measure: "count", by: "department", split: "status", ...yr } },
  ] as { q: string; p: Partial<ReportParams> }[];
}

/* ------------------------------------------------------------------ */
/* Running a report                                                     */
/* ------------------------------------------------------------------ */
const select = {
  id: true, refNo: true, status: true, amount: true, payee: true, settleMethod: true, settleAmount: true, settledAt: true,
  submittedAt: true, completedAt: true, settleDate: true,
  type: { select: { name: true, category: true } },
  department: { select: { name: true } },
  requester: { select: { name: true } },
  settleAccount: { select: { name: true } },
  forDepartment: { select: { name: true } },
  splits: { select: { accountId: true, amount: true, account: { select: { name: true } } } },
} satisfies Prisma.RequestSelect;
type Row = Prisma.RequestGetPayload<{ select: typeof select }>;

const STATUS: Record<string, string> = { APPROVED: "Approved", PENDING: "In review", RETURNED: "Returned", REJECTED: "Declined", CANCELLED: "Cancelled" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function when(r: Row, basis: ReportParams["basis"]) {
  return basis === "approved" ? r.completedAt : basis === "paid" ? r.settleDate : r.submittedAt;
}

/** The label (and a sort key for dates) a request falls under for a dimension */
function keyOf(r: Row, d: Dimension, basis: ReportParams["basis"], account?: string | null): [string, string] {
  const t = when(r, basis);
  switch (d) {
    case "account": return [account ?? r.settleAccount?.name ?? (r.settledAt ? "No account recorded" : "Not paid yet"), ""];
    case "department": return [r.department.name, ""];
    case "spentFor": return [r.forDepartment?.name ?? r.department.name, ""];
    case "type": return [r.type.name, ""];
    case "method": return [r.settleMethod ?? "Not paid yet", ""];
    case "payee": return [r.payee ?? r.requester.name, ""];
    case "requester": return [r.requester.name, ""];
    case "status": return [STATUS[r.status] ?? r.status, ""];
    case "month": return t ? [`${MONTHS[t.getMonth()]} ${t.getFullYear()}`, `${t.getFullYear()}-${String(t.getMonth()).padStart(2, "0")}`] : ["No date", "9999"];
    case "quarter": return t ? [`Q${Math.floor(t.getMonth() / 3) + 1} ${t.getFullYear()}`, `${t.getFullYear()}-${Math.floor(t.getMonth() / 3)}`] : ["No date", "9999"];
  }
}

/** How much one request adds to the measure (0 = not part of it) */
function valueOf(r: Row, m: Measure): number {
  const settled = r.status === "APPROVED" && !!r.settledAt;
  const amt = r.settleAmount ?? r.amount;
  switch (m) {
    case "paid": return r.type.category === "EXPENSE" && settled ? amt : 0;
    case "received": return r.type.category === "INCOME" && settled ? amt : 0;
    case "approved": return r.type.category === "EXPENSE" && r.status === "APPROVED" ? r.amount : 0;
    case "net": return !settled ? 0 : r.type.category === "INCOME" ? amt : r.type.category === "EXPENSE" ? -amt : 0;
    case "count": return 1;
  }
}

export type ReportResult = Awaited<ReturnType<typeof runReport>>;

export async function runReport(p: ReportParams) {
  const where = auditWhere({ from: p.from, to: p.to, basis: p.basis, status: "", kind: p.kind, type: p.type, dept: p.dept, account: p.account });
  const all = await db.request.findMany({ where, select });
  // keep only requests that count towards the measure (e.g. "paid out" = paid expenses)
  const rows = all.filter((r) => p.measure === "count" || valueOf(r, p.measure) !== 0);

  const rowKeys = new Map<string, string>(); // label -> sort key
  const colKeys = new Map<string, string>();
  const cells = new Map<string, { value: number; count: number }>();
  const cellKey = (a: string, b: string) => `${a}\u0000${b}`;

  // A payment split across accounts is counted as one piece per account (its share), when accounts matter
  const byAccount = p.by === "account" || p.split === "account" || !!p.account;
  for (const r of rows) {
    const whole = r.settleAmount ?? r.amount;
    const pieces: { account: string | null; share: number }[] =
      byAccount && r.splits.length && whole > 0
        ? r.splits.filter((x) => !p.account || x.accountId === p.account).map((x) => ({ account: x.account.name, share: x.amount / whole }))
        : [{ account: null, share: 1 }];
    for (const piece of pieces) {
      const [rk, rs] = keyOf(r, p.by, p.basis, piece.account);
      const [ck, cs] = p.split ? keyOf(r, p.split, p.basis, piece.account) : ["Total", ""];
      rowKeys.set(rk, rs);
      colKeys.set(ck, cs);
      const c = cells.get(cellKey(rk, ck)) ?? { value: 0, count: 0 };
      c.value += valueOf(r, p.measure) * (p.measure === "count" ? 1 : piece.share);
      c.count++;
      cells.set(cellKey(rk, ck), c);
    }
  }

  const total = (pred: (k: string) => boolean) =>
    [...cells.entries()].filter(([k]) => pred(k)).reduce((s, [, c]) => s + c.value, 0);
  const rowTotal = new Map([...rowKeys.keys()].map((k) => [k, total((x) => x.startsWith(`${k}\u0000`))]));
  const colTotal = new Map([...colKeys.keys()].map((k) => [k, total((x) => x.endsWith(`\u0000${k}`))]));

  const order = (keys: Map<string, string>, totals: Map<string, number>, d: Dimension | "") =>
    [...keys.keys()].sort((a, b) =>
      d && TIME.includes(d) ? keys.get(a)!.localeCompare(keys.get(b)!) : Math.abs(totals.get(b)!) - Math.abs(totals.get(a)!) || a.localeCompare(b),
    );

  let cols = order(colKeys, colTotal, p.split);
  // keep wide splits readable: the 8 biggest, the rest as "Other"
  let other: string[] = [];
  if (p.split && !TIME.includes(p.split) && cols.length > 8) {
    other = cols.slice(7);
    cols = [...cols.slice(0, 7), "Other"];
  }
  const rowsOut = order(rowKeys, rowTotal, p.by).map((label) => ({
    label,
    total: rowTotal.get(label)!,
    count: [...colKeys.keys()].reduce((n, c) => n + (cells.get(cellKey(label, c))?.count ?? 0), 0),
    cells: cols.map((c) =>
      c === "Other"
        ? other.reduce((s, o) => s + (cells.get(cellKey(label, o))?.value ?? 0), 0)
        : cells.get(cellKey(label, c))?.value ?? 0,
    ),
  }));
  const colTotals = cols.map((c) => (c === "Other" ? other.reduce((s, o) => s + colTotal.get(o)!, 0) : colTotal.get(c) ?? 0));

  return {
    rows: rowsOut,
    cols,
    colTotals,
    grand: rowsOut.reduce((s, r) => s + r.total, 0),
    requests: rows.length,
    split: !!p.split,
  };
}

/** One sentence answering the question, e.g. "GH₵12,300 was paid out from 3 accounts between 1 Jan and 30 Nov 2026 (45 payments)." */
export function headline(p: ReportParams, r: ReportResult, fmt: (n: number) => string, range: string) {
  const names: Record<Dimension, [string, string]> = {
    account: ["account", "accounts"], department: ["department", "departments"], spentFor: ["department", "departments"], type: ["request type", "request types"],
    month: ["month", "months"], quarter: ["quarter", "quarters"], method: ["payment method", "payment methods"],
    payee: ["person", "people"], requester: ["person", "people"], status: ["status", "statuses"],
  };
  const groups = `${r.rows.length} ${names[p.by][r.rows.length === 1 ? 0 : 1]}`;
  const n = r.requests;
  switch (p.measure) {
    case "paid": return `${fmt(r.grand)} was paid out across ${groups}, ${range} (${n} payment${n === 1 ? "" : "s"}).`;
    case "received": return `${fmt(r.grand)} was received across ${groups}, ${range} (${n} record${n === 1 ? "" : "s"}).`;
    case "approved": return `${fmt(r.grand)} of spending was approved across ${groups}, ${range} (${n} request${n === 1 ? "" : "s"}).`;
    case "net": return `${r.grand >= 0 ? "Received" : "Paid out"} ${fmt(Math.abs(r.grand))} more than ${r.grand >= 0 ? "was paid out" : "was received"}, ${range}.`;
    case "count": return `${n} request${n === 1 ? "" : "s"} across ${groups}, ${range}.`;
  }
}
