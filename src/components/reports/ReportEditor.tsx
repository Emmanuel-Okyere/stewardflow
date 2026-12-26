"use client";
import { StickyForm } from "@/components/StickyForm";
import { useActionState, useState } from "react";
import { ChevronDown, Send, Save, Sparkles, CheckCircle2 } from "lucide-react";
import { saveReport } from "@/app/(app)/dept-reports/actions";
import { REPORT_SECTIONS, type Answers } from "@/lib/report-template";
import { Flash } from "../ui";
import { SubmitButton } from "../SubmitButton";

type Prog = { id: string; title: string; when: string | null; budget: number; status: string; attendance: string; actualCost: string; note: string };

const STATUS: [string, string][] = [["DONE", "Held"], ["POSTPONED", "Postponed"], ["CANCELLED", "Cancelled"], ["UPCOMING", "Not yet"]];

export function ReportEditor({
  reportId, required, answers, programmes, financials, currency,
}: {
  reportId: string;
  required: string[];
  answers: Answers;
  programmes: Prog[];
  financials: { budget: number | null; received: number; spent: number };
  currency: string;
}) {
  const [state, action] = useActionState(saveReport, null);
  const [vals, setVals] = useState<Answers>(answers);
  const filled = (keys: string[]) => keys.some((k) => (vals[k] ?? "").trim() !== "");
  const [open, setOpen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(REPORT_SECTIONS.map((s) => [s.key, required.includes(s.key) || s.fields.some((f) => answers[f.key])])),
  );
  const fmt = (n: number) => new Intl.NumberFormat("en-GH", { style: "currency", currency }).format(n);
  const requiredDone = REPORT_SECTIONS.filter((s) => required.includes(s.key)).filter((s) =>
    s.key === "financial" || filled(s.fields.map((f) => f.key)) || (s.key === "programmes" && programmes.length > 0),
  ).length;
  const requiredCount = REPORT_SECTIONS.filter((s) => required.includes(s.key)).length;

  return (
    <StickyForm action={action} className="grid gap-6 xl:grid-cols-[1fr_300px]">
      <input type="hidden" name="reportId" value={reportId} />
      <div className="min-w-0 space-y-3">
        <Flash error={state?.error} ok={state?.ok} />
        {REPORT_SECTIONS.map((sec) => {
          const req = required.includes(sec.key);
          const has = filled(sec.fields.map((f) => f.key));
          const isOpen = open[sec.key];
          return (
            <section key={sec.key} className="card overflow-hidden">
              <button
                type="button"
                onClick={() => setOpen((o) => ({ ...o, [sec.key]: !o[sec.key] }))}
                className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-brand-50/40"
                aria-expanded={isOpen}
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-xs font-bold text-brand-700">{sec.number}</span>
                <span className="flex-1 font-bold"><span className={req ? "req" : ""}>{sec.title}</span></span>
                {sec.auto && <span className="chip bg-sky-50 text-sky-700"><Sparkles size={11} /> Pre-filled</span>}
                {has ? <CheckCircle2 size={17} className="text-[#2a9d8f]" /> : req ? <span className="chip bg-amber-50 text-amber-700">Required</span> : <span className="text-xs text-muted">Optional</span>}
                <ChevronDown size={18} className={`text-muted transition ${isOpen ? "rotate-180" : ""}`} />
              </button>
              <div className={isOpen ? "space-y-4 border-t border-line p-5" : "hidden"}>
                {sec.hint && <p className="text-sm text-muted">{sec.hint}</p>}

                {sec.key === "programmes" && (
                  programmes.length === 0 ? (
                    <p className="rounded-xl bg-canvas p-3 text-sm text-muted">No programmes from your approved plan fall in this period.</p>
                  ) : (
                    <ul className="space-y-3">
                      {programmes.map((p) => (
                        <li key={p.id} className="rounded-xl border border-line p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-semibold">{p.title}</p>
                              <p className="text-xs text-muted">{p.when ? new Date(p.when).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "No date"} · budget {fmt(p.budget)}</p>
                            </div>
                            <div className="flex rounded-lg bg-canvas p-0.5">
                              {STATUS.map(([v, l]) => (
                                <label key={v} className="cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold text-muted has-[:checked]:bg-white has-[:checked]:text-ink has-[:checked]:shadow-sm">
                                  <input type="radio" name={`pu_status_${p.id}`} value={v} defaultChecked={p.status === v} className="sr-only" />
                                  {l}
                                </label>
                              ))}
                            </div>
                          </div>
                          <div className="mt-2 grid gap-2 sm:grid-cols-[120px_150px_1fr]">
                            <input name={`pu_att_${p.id}`} defaultValue={p.attendance} inputMode="numeric" className="input !py-1.5" placeholder="Attendance" />
                            <input name={`pu_cost_${p.id}`} defaultValue={p.actualCost} inputMode="decimal" className="input !py-1.5" placeholder="Actual cost" />
                            <input name={`pu_note_${p.id}`} defaultValue={p.note} className="input !py-1.5" placeholder="Notes" />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )
                )}

                {sec.key === "financial" && (
                  <dl className="grid grid-cols-3 gap-2 rounded-xl bg-canvas p-3 text-sm">
                    <div><dt className="text-xs text-muted">Approved budget</dt><dd className="font-bold tabular-nums">{financials.budget != null ? fmt(financials.budget) : "—"}</dd></div>
                    <div><dt className="text-xs text-muted">Funds received</dt><dd className="font-bold tabular-nums">{fmt(financials.received)}</dd></div>
                    <div><dt className="text-xs text-muted">Expenditure</dt><dd className="font-bold tabular-nums">{fmt(financials.spent)}</dd></div>
                  </dl>
                )}

                {sec.fields.map((f) => (
                  <div key={f.key}>
                    <label className="label" htmlFor={f.key}>{f.label}</label>
                    {f.type === "textarea" ? (
                      <textarea id={f.key} name={`a_${f.key}`} rows={3} className="input" placeholder={f.hint} value={vals[f.key] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} />
                    ) : (
                      <input id={f.key} name={`a_${f.key}`} type={f.type === "number" ? "number" : "text"} min={0} className="input sm:max-w-[200px]" value={vals[f.key] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} />
                    )}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <aside className="space-y-3 xl:sticky xl:top-6 xl:self-start">
        <div className="card p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-muted">Required sections</p>
          <p className="mt-1 text-2xl font-extrabold">{requiredDone} / {requiredCount}</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-brand-50"><div className="h-full rounded-full bg-[#2a9d8f]" style={{ width: `${requiredCount ? (requiredDone / requiredCount) * 100 : 100}%` }} /></div>
          <p className="mt-3 text-xs text-muted">Only fill in what applies. Optional sections you leave empty won't appear on the printed report.</p>
        </div>
        {state?.error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 ring-1 ring-rose-200">{state.error}</p>}
        <SubmitButton name="intent" value="submit" className="btn-primary w-full !py-3" confirm="Submit this report for approval?"><Send size={16} /> Submit for approval</SubmitButton>
        <SubmitButton name="intent" value="draft" className="btn-secondary w-full" confirm="Save this report as a draft?"><Save size={16} /> Save draft</SubmitButton>
      </aside>
    </StickyForm>
  );
}
