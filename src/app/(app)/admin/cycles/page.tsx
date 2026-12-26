import { CalendarRange, BellRing } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { date } from "@/lib/format";
import { dueInfo } from "@/lib/planning";
import { DEFAULT_REQUIRED, REPORT_SECTIONS } from "@/lib/report-template";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { DueChip } from "@/components/plans/chips";
import { createCycle, createQuarterlyCycles, sendReminders, updateCycle } from "../planning-actions";

export const metadata = { title: "Planning cycles" };

export default async function Cycles() {
  await requireAdmin();
  const cycles = await db.cycle.findMany({
    orderBy: [{ periodStart: "desc" }],
    include: { _count: { select: { plans: { where: { submittedAt: { not: null } } }, reports: { where: { submittedAt: { not: null } } } } } },
  });
  const depts = await db.department.count({ where: { isActive: true } });
  const year = new Date().getFullYear() + (new Date().getMonth() >= 9 ? 1 : 0);
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  return (
    <>
      <PageHeader title="Planning cycles" subtitle="Deadlines for budgets & programmes and departmental reports" />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <ul className="space-y-3">
          {cycles.map((c) => {
            const submitted = c.kind === "PLAN" ? c._count.plans : c._count.reports;
            const req = (c.requiredSections ?? "").split(",");
            return (
              <li key={c.id} className="card p-5">
                <details>
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3">
                    <span className={`grid h-10 w-10 place-items-center rounded-xl ${c.kind === "PLAN" ? "bg-brand-50 text-brand-600" : "bg-emerald-50 text-emerald-700"}`}><CalendarRange size={19} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{c.title} {c.status === "CLOSED" && <span className="chip ml-1 bg-slate-100 text-slate-500">Closed</span>}</p>
                      <p className="text-xs text-muted">{c.kind === "PLAN" ? "Budget & Programmes" : "Departmental report"} · {date(c.periodStart)} – {date(c.periodEnd)} · {submitted} of {depts} submitted</p>
                    </div>
                    <DueChip info={dueInfo(c.dueAt)} />
                    <span className="text-xs font-semibold text-brand-600">Edit</span>
                  </summary>
                  <div className="mt-4 grid gap-4 border-t border-line pt-4 lg:grid-cols-[1fr_auto]">
                    <ActionForm action={updateCycle} submit="Save" className="space-y-3">
                      <input type="hidden" name="id" value={c.id} />
                      <div className="grid gap-3 sm:grid-cols-[1fr_170px_140px]">
                        <input name="title" defaultValue={c.title} className="input" />
                        <input name="dueAt" type="date" defaultValue={iso(c.dueAt)} className="input" aria-label="Deadline" />
                        <select name="status" defaultValue={c.status} className="input"><option value="OPEN">Open</option><option value="CLOSED">Closed</option></select>
                      </div>
                      {c.kind === "REPORT" && (
                        <fieldset>
                          <legend className="label">Required sections</legend>
                          <div className="flex flex-wrap gap-1.5">
                            {REPORT_SECTIONS.map((sec) => (
                              <label key={sec.key} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
                                <input type="checkbox" name="required" value={sec.key} defaultChecked={req.includes(sec.key)} className="h-3 w-3 accent-brand-600" /> {sec.title}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      )}
                    </ActionForm>
                    {c.status === "OPEN" && submitted < depts && (
                      <ActionForm action={sendReminders} confirm="Send reminders to the departments that haven't submitted?" submit={<><BellRing size={15} /> Remind {depts - submitted} late</>} submitClass="btn-secondary" className="space-y-2 self-end">
                        <input type="hidden" name="id" value={c.id} />
                      </ActionForm>
                    )}
                  </div>
                </details>
              </li>
            );
          })}
          {cycles.length === 0 && <li className="card p-8 text-center text-sm text-muted">No cycles yet. Create one on the right.</li>}
        </ul>

        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-1 font-bold">Quarterly reports</h2>
            <p className="mb-4 text-xs text-muted">Creates Q1–Q4 report periods for a year</p>
            <ActionForm action={createQuarterlyCycles} confirm="Create the quarterly cycles?" submit="Create quarters" className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div><label className="label">Year</label><input name="year" type="number" defaultValue={year} className="input" /></div>
                <div><label className="label">Due after quarter (days)</label><input name="dueDays" type="number" defaultValue={14} min={0} max={90} className="input" /></div>
              </div>
            </ActionForm>
          </section>
          <section className="card p-5">
            <h2 className="mb-4 font-bold">New cycle</h2>
            <ActionForm action={createCycle} confirm="Create this cycle?" submit="Create cycle" className="space-y-3">
              <select name="kind" className="input"><option value="PLAN">Budget & Programmes</option><option value="REPORT">Departmental report</option></select>
              <label className="block"><span className="label">Title</span><input name="title" required className="input" placeholder={`e.g. ${year} Budget & Programmes`} /></label>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="label">Period from</label><input name="periodStart" type="date" required defaultValue={`${year}-01-01`} className="input" /></div>
                <div><label className="label">to</label><input name="periodEnd" type="date" required defaultValue={`${year}-12-31`} className="input" /></div>
              </div>
              <div><label className="label">Deadline</label><input name="dueAt" type="date" required className="input" /></div>
              <details className="text-sm">
                <summary className="cursor-pointer font-semibold text-muted">Required report sections</summary>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {REPORT_SECTIONS.map((sec) => (
                    <label key={sec.key} className="flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs has-[:checked]:bg-brand-50">
                      <input type="checkbox" name="required" value={sec.key} defaultChecked={DEFAULT_REQUIRED.includes(sec.key)} className="h-3 w-3 accent-brand-600" /> {sec.title}
                    </label>
                  ))}
                </div>
              </details>
            </ActionForm>
          </section>
        </div>
      </div>
    </>
  );
}
