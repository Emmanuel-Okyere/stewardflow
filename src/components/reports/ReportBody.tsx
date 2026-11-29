import { REPORT_SECTIONS, sectionHasContent, type Answers } from "@/lib/report-template";
import { date, money } from "@/lib/format";

type Update = { status: string; attendance: number | null; actualCost: number | null; note: string | null; programme: { title: string; plannedDate: Date | null; suggestedDate: Date | null } };

const UPDATE_LABEL: Record<string, string> = { DONE: "Held", POSTPONED: "Postponed", CANCELLED: "Cancelled", UPCOMING: "Not yet" };

/** A submitted report, showing only the sections that were filled in */
export function ReportBody({
  answers, updates, financials, currency, paper = false,
}: {
  answers: Answers;
  updates: Update[];
  financials: { budget: number | null; received: number; spent: number };
  currency: string;
  paper?: boolean;
}) {
  const fmt = (n: number) => money(n, currency);
  const h = paper ? "mb-1.5 mt-5 text-[14px] font-bold uppercase" : "mb-2 font-bold";
  const wrap = paper ? "" : "card p-5";
  return (
    <div className={paper ? "" : "space-y-4"}>
      {REPORT_SECTIONS.map((sec) => {
        const hasText = sectionHasContent(sec, answers);
        const showProgs = sec.key === "programmes" && updates.length > 0;
        const showFin = sec.key === "financial";
        if (!hasText && !showProgs && !showFin) return null;
        return (
          <section key={sec.key} className={wrap}>
            <h2 className={h}>{sec.number}. {sec.title}</h2>
            {showProgs && (
              <table className={`mb-3 w-full text-sm ${paper ? "border border-black/40" : ""}`}>
                <thead className={paper ? "bg-black/5" : "bg-brand-50/50"}>
                  <tr><th className="px-2 py-1.5 text-left">Programme</th><th className="px-2 py-1.5 text-left">Date</th><th className="px-2 py-1.5 text-left">Status</th><th className="px-2 py-1.5 text-right">Attendance</th><th className="px-2 py-1.5 text-right">Cost</th></tr>
                </thead>
                <tbody>
                  {updates.map((u, i) => (
                    <tr key={i} className="border-t border-line align-top">
                      <td className="px-2 py-1.5">{u.programme.title}{u.note && <span className="block text-xs text-muted">{u.note}</span>}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">{date(u.programme.suggestedDate ?? u.programme.plannedDate)}</td>
                      <td className="px-2 py-1.5">{UPDATE_LABEL[u.status] ?? u.status}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{u.attendance ?? "—"}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{u.actualCost != null ? fmt(u.actualCost) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {showFin && (
              <dl className="mb-2 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                <div><dt className="text-muted">Budget allocated</dt><dd className="font-semibold">{financials.budget != null ? fmt(financials.budget) : "—"}</dd></div>
                <div><dt className="text-muted">Funds received</dt><dd className="font-semibold">{fmt(financials.received)}</dd></div>
                <div><dt className="text-muted">Expenditure</dt><dd className="font-semibold">{fmt(financials.spent)}</dd></div>
                <div><dt className="text-muted">Outstanding</dt><dd className="font-semibold">{answers.outstanding ? fmt(Number(answers.outstanding)) : "—"}</dd></div>
              </dl>
            )}
            {sec.fields
              .filter((f) => answers[f.key] && !(sec.key === "financial" && f.key === "outstanding"))
              .map((f) => (
                <div key={f.key} className="mb-2 text-sm">
                  {sec.fields.length > 1 && <p className={paper ? "font-semibold" : "text-xs font-semibold uppercase tracking-wide text-muted"}>{f.label}</p>}
                  <p className="whitespace-pre-wrap leading-relaxed">{answers[f.key]}</p>
                </div>
              ))}
          </section>
        );
      })}
    </div>
  );
}
