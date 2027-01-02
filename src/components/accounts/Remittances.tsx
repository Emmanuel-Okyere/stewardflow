import Link from "next/link";
import { AlertTriangle, BellRing, Building2, CheckCircle2, CircleDashed, Clock3, Plus } from "lucide-react";
import type { AccountView } from "@/lib/accounts";

type Body = AccountView["bodies"][number];
type Month = Body["months"][number];

const STATE = {
  PAID: { label: "Paid", cls: "text-emerald-700", bar: "bg-emerald-500", Icon: CheckCircle2 },
  OVERDUE: { label: "Overdue", cls: "text-rose-700", bar: "bg-rose-500", Icon: AlertTriangle },
  DUE: { label: "Due now", cls: "text-amber-800", bar: "bg-amber-500", Icon: BellRing },
  NOT_YET: { label: "Building up", cls: "text-slate-500", bar: "bg-slate-400", Icon: Clock3 },
  NONE: { label: "Nothing owed", cls: "text-slate-500", bar: "bg-slate-300", Icon: CircleDashed },
} as const;

/** One colour each, used everywhere on the Main account page */
export const BODY_TONE = {
  district: { dot: "bg-amber-400", chip: "bg-amber-50 text-amber-900 ring-amber-200" },
  conference: { dot: "bg-violet-400", chip: "bg-violet-50 text-violet-900 ring-violet-200" },
} as const;

const dayMonth = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
export const raiseHref = (typeKey: string, body: string, m: { key: string; open: number }) => `/requests/new?type=${typeKey}&${body}=${m.key}&amount=${m.open}`;
/** Still to pay, and nobody has raised it yet */
export const needsRaising = (m: Month) => (m.state === "OVERDUE" || m.state === "DUE") && m.open > 0 && !m.raised.length;

/** District and Conference, month by month: what is owed, what is paid, and the payment to raise */
export function Remittances({ bodies, year, typeKey, fmt }: { bodies: Body[]; year: number; typeKey: string | null; fmt: (n: number) => string }) {
  const show = (m: Month) => (m.owed > 0 || m.paid > 0) && (m.key.startsWith(String(year)) || m.brought || m.balance > 0);
  const months = [...new Map(bodies.flatMap((b) => b.months.filter(show).map((m) => [m.key, m] as const))).values()].sort((a, b) => a.key.localeCompare(b.key));
  return (
    <section className="card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Building2 size={18} className="text-brand-600" /> District and Conference</h2>
        <div className="flex flex-wrap gap-2 text-xs">
          {bodies.map((b) => (
            <span key={b.key} className={`rounded-lg px-2 py-1 font-semibold ring-1 ${BODY_TONE[b.key].chip}`}>{b.name} owed {fmt(b.atLocal + b.toBePaid)}</span>
          ))}
        </div>
      </div>
      {months.length === 0 ? (
        <p className="rounded-xl bg-slate-50 p-4 text-sm text-muted">Nothing owed for {year} yet.</p>
      ) : (
        <div className="@container"><div className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
          {months.map((head) => (
            <div key={head.key} className="rounded-2xl ring-1 ring-slate-200">
              <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
                <span className="font-bold">{head.label}</span>
                <span className="whitespace-nowrap text-xs text-muted">by {dayMonth(head.due)}</span>
              </div>
              <div className="divide-y divide-slate-100">
                {bodies.map((b) => {
                  const m = b.months.find((x) => x.key === head.key);
                  if (!m || !show(m)) return null;
                  const st = STATE[m.state];
                  return (
                    <div key={b.key} className="px-4 py-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 font-semibold text-slate-700"><i className={`h-2 w-2 rounded-full ${BODY_TONE[b.key].dot}`} />{b.name}</span>
                        <span className={`inline-flex items-center gap-1 font-bold ${st.cls}`}><st.Icon size={12} />{st.label}{m.daysLate ? ` · ${m.daysLate}d` : ""}</span>
                      </div>
                      <div className="mt-1 text-lg font-extrabold tabular-nums">{fmt(m.owed)}</div>
                      {m.paid > 0 && m.state !== "PAID" && (
                        <>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><i className={`block h-full ${st.bar}`} style={{ width: `${m.owed > 0 ? Math.min(100, (m.paid / m.owed) * 100) : 100}%` }} /></div>
                          <div className="mt-1 text-xs text-muted">Paid {fmt(m.paid)}{m.balance > 0 ? ` · ${fmt(m.balance)} left` : ""}</div>
                        </>
                      )}
                      {(m.payments.length > 0 || (m.raised.length > 0 && m.open > 0)) && (
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                          {m.payments.map((p) => <Link key={p.id} href={`/requests/${p.id}`} className="font-semibold text-brand-700 hover:underline">{p.refNo} · paid {dayMonth(p.date)}</Link>)}
                          {m.open > 0 && m.raised.map((r) => (
                            <Link key={r.id} href={`/requests/${r.id}`} className="font-semibold text-brand-700 hover:underline">
                              {r.refNo} · {r.status === "APPROVED" ? "approved, awaiting payment" : r.status === "PENDING" ? "in approval" : r.status.toLowerCase()}
                            </Link>
                          ))}
                        </div>
                      )}
                      {typeKey && needsRaising(m) && (
                        <Link href={raiseHref(typeKey, b.key, m)} className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline"><Plus size={13} /> Raise payment</Link>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div></div>
      )}
    </section>
  );
}
