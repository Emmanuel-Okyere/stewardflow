import Link from "next/link";
import { Download, Printer, Search, CalendarDays, Banknote, HandCoins, Paperclip } from "lucide-react";
import { db } from "@/lib/db";
import { accountsLabel, date, deptLabel, money, plural } from "@/lib/format";
import { BOOK, bookPeriods, bookQuery, loadBook, stage, STAGES, summarize, type BookFilters, type BookRow } from "@/lib/finance-book";
import { PAYMENT_METHODS, RECEIPT_METHODS } from "@/lib/documents";
import { LiveFilterForm } from "@/components/LiveFilterForm";
import { SearchSelect } from "@/components/SearchSelect";
import { RowLink } from "@/components/RowLink";
import { StatusBadge } from "@/components/ui";

// colour per stage: done / owed / review / back / closed
const STAGE_COLOR = { done: "#2a9d8f", owed: "#2f6db5", review: "#d69e2e", back: "#94a3b8", closed: "#e11d48" } as const;

const dayLabel = (d: string) =>
  d === "No date" ? d : new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${d}T00:00:00`));

export async function FinanceBook({ f, currency }: { f: BookFilters; currency: string }) {
  const fmt = (n: number) => money(n, currency);
  const book = BOOK[f.kind];
  const income = f.kind === "income";
  const [rows, depts, accounts, types] = await Promise.all([
    loadBook(f),
    db.department.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.paymentAccount.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.requestType.findMany({ where: { category: income ? "INCOME" : "EXPENSE" }, orderBy: { sortOrder: "asc" }, select: { key: true, name: true } }),
  ]);
  const s = summarize(rows, f);
  const q = bookQuery(f);
  const single = f.from === f.to;
  const period = bookPeriods().find((p) => p.from === f.from && p.to === f.to)?.label;
  const range = single ? date(f.from) : `${date(f.from)} – ${date(f.to)}`;
  const when = period ? `${period}${period === "Today" || period === "Yesterday" ? ` (${date(f.from)})` : ""}` : range;
  const stages = s.stages.filter((x) => x.count && STAGES[f.kind][x.key]);
  const barTotal = stages.reduce((n, x) => n + x.amount, 0) || 1;
  const noun = s.count === 1 ? book.noun[0] : book.noun[1];

  const sentence =
    s.count === 0
      ? `No ${book.noun[1]} for ${period ? `${period[0]!.toLowerCase()}${period.slice(1)}${single ? ` (${date(f.from)})` : ""}` : range}.`
      : income
        ? `${when}: ${s.count} ${noun} for ${fmt(s.amount)}. ${fmt(s.done.amount)} confirmed received${s.stages.find((x) => x.key === "review")!.count ? `, ${s.stages.find((x) => x.key === "review")!.count} awaiting confirmation` : ""}.`
        : `${when}: ${s.count} ${noun} for ${fmt(s.amount)}. ${fmt(s.done.amount)} paid${s.stages.find((x) => x.key === "owed")!.count ? `, ${fmt(s.stages.find((x) => x.key === "owed")!.amount)} approved and still to pay` : ""}${s.stages.find((x) => x.key === "review")!.count ? `, ${s.stages.find((x) => x.key === "review")!.count} awaiting approval` : ""}.`;

  return (
    <div>
      {/* Period + filters */}
      <div className="border-b border-line">
        <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-2.5 [scrollbar-width:none]">
          <CalendarDays size={15} className="mx-1 shrink-0 text-muted" />
          {bookPeriods().map((p) => (
            <Link key={p.label} href={`/requests?${bookQuery(f, { from: p.from, to: p.to })}`}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${p.from === f.from && p.to === f.to ? "bg-brand-600 text-white" : "bg-canvas text-muted hover:bg-brand-50 hover:text-ink"}`}>
              {p.label}
            </Link>
          ))}
        </div>
        <LiveFilterForm className="grid grid-cols-2 gap-2 px-3 pb-3 md:grid-cols-4 xl:grid-cols-6">
          <input type="hidden" name="view" value={income ? "income" : "expenses"} />
          <label className="col-span-2 relative md:col-span-4 xl:col-span-2">
            <span className="sr-only">Search</span>
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input name="q" defaultValue={f.q} placeholder="Search title, ref, name or cheque no." className="input !pl-9" />
          </label>
          <label className="text-xs font-semibold text-muted">From<input type="date" name="from" defaultValue={f.from} max={f.to} className="input mt-1" /></label>
          <label className="text-xs font-semibold text-muted">To<input type="date" name="to" defaultValue={f.to} min={f.from} className="input mt-1" /></label>
          <label className="text-xs font-semibold text-muted">By
            <select name="basis" defaultValue={f.basis} className="input mt-1">{Object.entries(book.basis).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label className="text-xs font-semibold text-muted">Status
            <select name="status" defaultValue={f.status} className="input mt-1">{book.status.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <div className="text-xs font-semibold text-muted">Department
            <div className="mt-1"><SearchSelect name="dept" defaultValue={f.dept} className="input"><option value="">All departments</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</SearchSelect></div>
          </div>
          {accounts.length > 0 && (
            <label className="text-xs font-semibold text-muted">{income ? "Paid into" : "Paid from"}
              <select name="account" defaultValue={f.account} className="input mt-1"><option value="">All accounts</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            </label>
          )}
          <label className="text-xs font-semibold text-muted">Method
            <select name="method" defaultValue={f.method} className="input mt-1"><option value="">Any method</option>{(income ? RECEIPT_METHODS : PAYMENT_METHODS).map((m) => <option key={m}>{m}</option>)}</select>
          </label>
          {types.length > 1 && (
            <label className="text-xs font-semibold text-muted">Type
              <select name="type" defaultValue={f.type} className="input mt-1"><option value="">All types</option>{types.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}</select>
            </label>
          )}
        </LiveFilterForm>
      </div>

      {/* Summary */}
      <div className="border-b border-line p-4 sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <p className="w-full text-base font-bold text-ink sm:w-auto sm:min-w-0 sm:flex-1 sm:text-lg">{sentence}</p>
          <div className="flex gap-2">
            <a href={`/print/book?${q}`} target="_blank" className="btn-secondary !py-2"><Printer size={16} /> Print</a>
            <a href={`/api/book?${q}`} className="btn-secondary !py-2"><Download size={16} /> Spreadsheet</a>
          </div>
        </div>

        {s.count > 0 && (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
              <Tile label={income ? "Recorded" : "Raised"} value={fmt(s.amount)} sub={plural(s.count, income ? "record" : "request")} Icon={income ? HandCoins : Banknote} />
              <Tile label={income ? "Received" : "Paid"} value={fmt(s.done.amount)} sub={plural(s.done.count, income ? "record" : "payment")} tone="good" />
              {income ? (
                <Tile label="Difference" value={`${s.variance > 0 ? "+" : ""}${fmt(s.variance)}`} sub="received minus declared" tone={Math.abs(s.variance) >= 0.01 ? "warn" : undefined} />
              ) : (
                <Tile label="Still to pay" value={fmt(s.stages.find((x) => x.key === "owed")!.amount)} sub={plural(s.stages.find((x) => x.key === "owed")!.count, "approved request")} />
              )}
              <Tile label={income ? "Awaiting confirmation" : "Awaiting approval"} value={fmt(s.stages.find((x) => x.key === "review")!.amount)} sub={plural(s.stages.find((x) => x.key === "review")!.count, "item")} />
            </div>

            {/* Where the money is */}
            <div className="mt-4">
              <div className="flex h-3 gap-[2px] overflow-hidden rounded-full bg-canvas" role="img" aria-label={stages.map((x) => `${STAGES[f.kind][x.key]} ${fmt(x.amount)}`).join(", ")}>
                {stages.map((x) => (
                  <span key={x.key} title={`${STAGES[f.kind][x.key]}: ${fmt(x.amount)} (${x.count})`} style={{ width: `${(x.amount / barTotal) * 100}%`, background: STAGE_COLOR[x.key] }} className="h-full min-w-[4px] first:rounded-l-full last:rounded-r-full" />
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                {stages.map((x) => (
                  <span key={x.key} className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: STAGE_COLOR[x.key] }} />
                    {STAGES[f.kind][x.key]} <b className="font-semibold text-ink">{fmt(x.amount)}</b> ({x.count})
                  </span>
                ))}
              </div>
            </div>

            {/* Breakdowns */}
            <div className="mt-5 grid gap-4 md:grid-cols-3">
              <Breakdown title="By department" rows={s.byDepartment} fmt={fmt} />
              <Breakdown title={income ? "By account (received)" : "By account (paid)"} rows={s.byAccount} fmt={fmt} empty={income ? "Nothing received yet" : "Nothing paid yet"} />
              <Breakdown title={income ? "By how it came in" : "By payment method"} rows={s.byMethod} fmt={fmt} empty={income ? "Nothing received yet" : "Nothing paid yet"} />
            </div>
          </>
        )}
      </div>

      {/* Day by day */}
      {s.days.map((d) => (
        <section key={d.day}>
          <div className="flex items-center gap-3 border-y border-line bg-canvas px-4 py-2 text-sm">
            <span className="font-bold">{dayLabel(d.day)}</span>
            <span className="text-muted">{plural(d.count, "item")}</span>
            <span className="ml-auto font-bold tabular-nums">{fmt(d.amount)}</span>
          </div>
          {/* phones and narrow windows */}
          <ul className="divide-y divide-line xl:hidden">
            {d.rows.map((r) => (
              <li key={r.id}>
                <Link href={`/requests/${r.id}`} className="block px-4 py-3 hover:bg-brand-50/40">
                  <div className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate font-semibold">{r.title}</span>
                    <span className="shrink-0 font-bold tabular-nums">{fmt(r.amount)}</span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted">{r.refNo} · {deptLabel(r)} · {person(r, income)}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                    <StageChip r={r} kind={f.kind} />
                    {r.settledAt && <span className="text-muted">{settled(r, fmt)}</span>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {/* wider screens */}
          <div className="hidden overflow-x-auto xl:block">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-line">
                {d.rows.map((r) => (
                  <RowLink key={r.id} href={`/requests/${r.id}`} className="cursor-pointer align-top hover:bg-brand-50/40">
                    <td className="w-[110px] whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold">{r.refNo}</td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-ink">{r.title}</p>
                      <p className="text-xs text-muted">{deptLabel(r)} · {income ? "brought in by" : "raised by"} {person(r, income)}{r._count.attachments ? <> · <Paperclip size={11} className="inline" /> {r._count.attachments}</> : null}</p>
                    </td>
                    <td className="w-[150px] px-3 py-3"><StageChip r={r} kind={f.kind} /></td>
                    <td className="w-[210px] px-3 py-3 text-xs text-muted">{r.settledAt ? settled(r, fmt) : r.docNo || r.certNo ? [r.docNo, r.certNo].filter(Boolean).join(" ") : "—"}</td>
                    <td className="w-[130px] whitespace-nowrap px-4 py-3 text-right font-bold tabular-nums">{fmt(r.amount)}</td>
                  </RowLink>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {s.count > 0 && (
        <div className="flex items-center gap-3 border-t-2 border-line bg-canvas/60 px-4 py-3 font-bold">
          <span>Total · {plural(s.count, "item")}</span>
          <span className="ml-auto tabular-nums">{fmt(s.amount)}</span>
        </div>
      )}
    </div>
  );
}

const person = (r: BookRow, income: boolean) => (income ? r.payee ?? r.requester.name : r.requester.name) + (!income && r.payee && r.payee !== r.requester.name ? ` · pay to ${r.payee}` : "");

function settled(r: BookRow, fmt: (n: number) => string) {
  return [
    `${fmt(r.settleAmount ?? r.amount)} by ${r.settleMethod}${r.settleRef ? ` ${r.settleRef}` : ""}`,
    accountsLabel(r),
    r.settleDate ? date(r.settleDate) : null,
  ].filter(Boolean).join(" · ");
}

function StageChip({ r, kind }: { r: BookRow; kind: BookFilters["kind"] }) {
  const st = stage(r, kind);
  if (st === "done" || st === "owed")
    return (
      <span className="chip" style={{ background: `${STAGE_COLOR[st]}1a`, color: STAGE_COLOR[st] === "#2a9d8f" ? "#1f7a6f" : "#24558d" }}>
        {STAGES[kind][st]}
      </span>
    );
  return <StatusBadge status={r.status} label={st === "review" ? STAGES[kind].review : undefined} />;
}

function Tile({ label, value, sub, Icon, tone }: { label: string; value: string; sub: string; Icon?: typeof Banknote; tone?: "good" | "warn" }) {
  return (
    <div className={`rounded-xl border p-3 ${tone === "good" ? "border-emerald-200 bg-emerald-50/50" : tone === "warn" ? "border-amber-200 bg-amber-50/60" : "border-line"}`}>
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">{Icon && <Icon size={13} />} {label}</p>
      <p className="mt-1 text-base font-extrabold tabular-nums text-ink sm:text-lg">{value}</p>
      <p className="text-xs text-muted">{sub}</p>
    </div>
  );
}

function Breakdown({ title, rows, fmt, empty = "—" }: { title: string; rows: [string, { count: number; amount: number }][]; fmt: (n: number) => string; empty?: string }) {
  const max = Math.max(1, ...rows.map(([, g]) => g.amount));
  return (
    <div>
      <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">{title}</h3>
      {rows.length === 0 ? <p className="text-xs text-muted">{empty}</p> : (
        <ul className="space-y-1.5 text-sm">
          {rows.slice(0, 6).map(([k, g]) => (
            <li key={k}>
              <div className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate">{k}</span><span className="shrink-0 font-semibold tabular-nums">{fmt(g.amount)}</span></div>
              <span className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-canvas"><span className="block h-full rounded-full bg-[#2f6db5]" style={{ width: `${(g.amount / max) * 100}%` }} /></span>
            </li>
          ))}
          {rows.length > 6 && <li className="text-xs text-muted">and {rows.length - 6} more</li>}
        </ul>
      )}
    </div>
  );
}

