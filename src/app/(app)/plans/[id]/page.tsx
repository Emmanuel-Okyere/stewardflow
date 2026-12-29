import { notFound } from "next/navigation";
import { CalendarDays, MapPin, Users, Wallet, MessageSquare, Check, Printer } from "lucide-react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { ago, date, money } from "@/lib/format";
import { BUDGET_CATEGORIES, canPreparePlan, canReview, canSeeDepartment, dueInfo, editableParts, isDecided, lineApproved, planTotals, reviewsAsAdmin, withCommittee } from "@/lib/planning";
import { deptBudgets } from "@/lib/budget";
import { PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { DueChip, PlanStatus } from "@/components/plans/chips";
import { PlanEditor } from "@/components/plans/PlanEditor";
import { AdjustBudget, BudgetLineReview, CompleteReviewButton, ProgrammeReview, ReturnPlan } from "@/components/plans/ReviewControls";
import { addPlanComment, approveRemainingLines, recommendRemainingProgrammes } from "../actions";

export const metadata = { title: "Plan" };

const PROG_DECISION: Record<string, { label: string; cls: string }> = {
  QUERY: { label: "Query", cls: "bg-sky-50 text-sky-700" },
  PENDING: { label: "Awaiting review", cls: "bg-slate-100 text-slate-600" },
  RECOMMENDED: { label: "Recommended", cls: "bg-emerald-50 text-emerald-700" },
  RESCHEDULED: { label: "Move date", cls: "bg-amber-50 text-amber-700" },
  NOT_RECOMMENDED: { label: "Not recommended", cls: "bg-rose-50 text-rose-700" },
};
const LINE_DECISION: Record<string, { label: string; cls: string }> = {
  QUERY: { label: "Query", cls: "bg-sky-50 text-sky-700" },
  PENDING: { label: "Awaiting review", cls: "bg-slate-100 text-slate-600" },
  APPROVED: { label: "Approved", cls: "bg-emerald-50 text-emerald-700" },
  REDUCED: { label: "Reduced", cls: "bg-amber-50 text-amber-700" },
  REJECTED: { label: "Declined", cls: "bg-rose-50 text-rose-700" },
};
const NOTE_TEXT: Record<string, string> = {
  CREATED: "started the plan", EDITED: "saved changes", SUBMITTED: "submitted to the committees", APPROVED: "approved (Elder in Charge)",
  RETURNED: "returned for changes", RETURNED_BUDGET: "returned the budget for changes", RETURNED_PROGRAMME: "returned the programmes for changes",
  RESUBMITTED: "submitted it again", ADJUSTED: "changed the budget", BUDGET_REVIEWED: "completed the budget review", PROGRAMMES_REVIEWED: "completed the programme review",
  FINALIZED: "plan is final", COMMENT: "commented",
};

const Asked = ({ title, by, note }: { title: string; by: string; note: string | null }) => (
  <div className="mb-4 rounded-2xl bg-sky-50 p-4 text-sm text-sky-900 ring-1 ring-sky-200">
    <b>{title}</b> <span className="text-sky-800/80">· {by}</span>
    <p className="mt-1 whitespace-pre-line break-words">{note}</p>
  </div>
);
const YouAsked = ({ note }: { note: string }) => <p className="mt-2 rounded-lg bg-sky-50 p-2.5 text-sm text-sky-900"><b>Asked before:</b> {note}</p>;

export default async function PlanPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string }> }) {
  const user = await requireUser();
  const org = await requireOrg();
  const { id } = await params;
  const { view } = await searchParams;
  const plan = await db.deptPlan.findUnique({
    where: { id },
    include: {
      cycle: true, department: true, preparedBy: true,
      programmes: { orderBy: [{ plannedDate: "asc" }, { sortOrder: "asc" }], include: { budgetLines: true } },
      budgetLines: { orderBy: { sortOrder: "asc" }, include: { programme: { select: { title: true } } } },
      notes: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!plan || !canSeeDepartment(user, plan.departmentId)) notFound();

  const people = await db.user.findMany({
    where: { id: { in: [...new Set([...plan.notes.map((n) => n.userId), plan.elderById, plan.budgetReviewedById, plan.programmesReviewedById].filter(Boolean) as string[])] } },
    select: { id: true, name: true },
  });
  const nameOf = (uid: string | null) => people.find((p) => p.id === uid)?.name ?? "StewardFlow";
  const cur = org.currency;
  const t = planTotals(plan.budgetLines);
  const parts = editableParts(plan);
  const mayEdit = parts.length > 0 && plan.cycle.status === "OPEN" && canPreparePlan(user, plan.departmentId, plan.cycle);
  const budgetIn = withCommittee(plan, "BUDGET"), progsIn = withCommittee(plan, "PROGRAMME");
  const [mayBudget, mayProgs] = await Promise.all([canReview(user, "BUDGET"), canReview(user, "PROGRAMME")]);
  const reviewingBudget = budgetIn && !plan.budgetReviewedAt && plan.budgetLines.length > 0 && mayBudget;
  const reviewingProgs = progsIn && !plan.programmesReviewedAt && plan.programmes.length > 0 && mayProgs;
  // an administrator can edit any plan, so open it for reading unless it is their own department's
  const own = user.terms.some((t) => t.departmentId === plan.departmentId);
  const editable = mayEdit && (view === "edit" || (view !== "review" && (own || plan.status === "DRAFT") && !reviewingBudget && !reviewingProgs));
  // what was last asked, by each committee whose part is with the department
  const asked = plan.status === "RETURNED" ? parts.flatMap((k) => plan.notes.filter((n) => n.action === `RETURNED_${k}`).slice(-1)) : [];
  const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

  const header = (
    <PageHeader
      back={{ href: `/plans?cycle=${plan.cycleId}`, label: "Budget & Programmes" }}
      title={plan.department.name}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          {plan.cycle.title} <PlanStatus status={plan.status} /> <DueChip info={dueInfo(plan.cycle.dueAt, plan.submittedAt)} />
        </span>
      }
      actions={!editable ? <span className="flex gap-2">{mayEdit && <Link href={`/plans/${plan.id}?view=edit`} className="btn-primary">Edit</Link>}<Link href={`/print/plan/${plan.id}`} target="_blank" className="btn-secondary"><Printer size={16} /> Print</Link></span> : undefined}
    />
  );

  if (editable) {
    return (
      <>
        {header}
        {plan.status === "RETURNED" && (asked.length ? asked.map((n) => (
          <Asked key={n.id} title={`${n.action === "RETURNED_BUDGET" ? "Finance Committee, about the budget" : "Programmes Committee, about the programmes"}`} by={nameOf(n.userId)} note={n.note} />
        )) : plan.elderComment ? <Asked title="Returned for changes" by={nameOf(plan.elderById)} note={plan.elderComment} /> : null)}
        <PlanEditor
          planId={plan.id}
          currency={cur}
          parts={parts}
          returned={plan.status === "RETURNED"}
          periodStart={iso(plan.cycle.periodStart)}
          periodEnd={iso(plan.cycle.periodEnd)}
          initial={{
            objectives: plan.objectives ?? "",
            programmes: plan.programmes.map((p) => ({
              key: p.id, title: p.title, objective: p.objective ?? "", plannedDate: iso(p.plannedDate), venue: p.venue ?? "", audience: p.audience ?? "",
              review: { decision: p.decision, note: p.decisionNote },
            })),
            budget: plan.budgetLines.map((l) => ({
              key: l.id, programmeKey: l.programmeId ?? "", description: l.description, category: l.category, requested: String(l.requested),
              review: { decision: l.decision, note: l.decisionNote },
            })),
          }}
        />
      </>
    );
  }

  const live = plan.status !== "DRAFT";
  const withDept = (k: string) => plan.status === "RETURNED" && parts.includes(k);
  const position = plan.status === "FINALIZED" ? (await deptBudgets(plan.cycle.year, { departmentIds: [plan.departmentId] })).get(plan.departmentId)! : null;
  const mayAdjust = plan.status === "FINALIZED" && mayBudget;
  const lineQueries = plan.budgetLines.filter((l) => l.decision === "QUERY").length, progQueries = plan.programmes.filter((p) => p.decision === "QUERY").length;
  const steps = [
    { label: "Prepared", what: "Submitted by the department", done: !!plan.submittedAt && live && plan.status !== "RETURNED", by: plan.preparedBy.name, at: plan.submittedAt, skip: false, state: plan.status === "RETURNED" ? "Making changes" : "Pending" },
    { label: "Finance Committee", what: plan.budgetLines.length ? `Budget · ${plan.budgetLines.length} line${plan.budgetLines.length === 1 ? "" : "s"}` : "No budget to review",
      done: live && !!plan.budgetReviewedAt, by: plan.budgetReviewedById ? nameOf(plan.budgetReviewedById) : null, at: plan.budgetReviewedAt, skip: plan.budgetLines.length === 0, state: withDept("BUDGET") ? "Waiting for changes" : budgetIn ? "Reviewing" : "Pending" },
    { label: "Programmes Committee", what: plan.programmes.length ? `Programmes · ${plan.programmes.length}` : "No programmes to review",
      done: live && !!plan.programmesReviewedAt, by: plan.programmesReviewedById ? nameOf(plan.programmesReviewedById) : null, at: plan.programmesReviewedAt, skip: plan.programmes.length === 0, state: withDept("PROGRAMME") ? "Waiting for changes" : progsIn ? "Reviewing" : "Pending" },
    { label: "Final", what: "Both reviews complete", done: plan.status === "FINALIZED", by: null, at: plan.finalizedAt, skip: false, state: "Pending" },
  ];
  const progsDecided = plan.programmes.filter((p) => isDecided(p.decision)).length;

  return (
    <>
      {header}

      <section className="card mb-6 grid grid-cols-2 gap-4 p-5 xl:grid-cols-4">
        {steps.map((s, i) => (
          <div key={s.label} className="flex items-start gap-3">
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold ${s.done ? "bg-[#2a9d8f] text-white" : "border-2 border-slate-200 text-slate-400"}`}>
              {s.done ? <Check size={15} strokeWidth={3} /> : i + 1}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold">{s.label}</p>
              <p className="truncate text-xs text-muted">{s.what}</p>
              <p className={`truncate text-xs ${s.done ? "font-semibold text-[#13734f]" : "text-muted/80"}`}>
                {s.skip ? "Not needed" : s.done ? [s.by, date(s.at)].filter(Boolean).join(" · ") || "Done" : s.state}
              </p>
            </div>
          </div>
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <section className="card grid grid-cols-3 divide-x divide-line">
            <div className="p-4"><p className="text-xs text-muted">Programmes</p><p className="text-xl font-extrabold">{plan.programmes.length}</p></div>
            <div className="p-4"><p className="text-xs text-muted">Requested</p><p className="text-xl font-extrabold tabular-nums">{money(t.requested, cur)}</p></div>
            <div className="p-4"><p className="text-xs text-muted">Approved</p><p className="text-xl font-extrabold tabular-nums">{t.decided ? money(t.approved, cur) : "—"}</p></div>
          </section>

          {plan.objectives && (
            <section className="card p-5">
              <h2 className="mb-2 font-bold">Objectives</h2>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{plan.objectives}</p>
            </section>
          )}

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <h2 className="flex items-center gap-2 font-bold"><CalendarDays size={17} /> Programmes</h2>
              {plan.programmes.length > 0 && plan.status === "IN_REVIEW" && <span className="text-xs text-muted">{progsDecided} of {plan.programmes.length} reviewed</span>}
            </div>
            {plan.programmes.length === 0 && <p className="px-5 py-6 text-sm text-muted">No programmes in this plan.</p>}
            <ul className="divide-y divide-line">
              {plan.programmes.map((p) => {
                const cost = p.budgetLines.reduce((a, l) => a + l.requested, 0);
                const d = PROG_DECISION[p.decision]!;
                return (
                  <li key={p.id} className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold">{p.title}</p>
                        <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                          <span className="inline-flex items-center gap-1"><CalendarDays size={12} /> {date(p.plannedDate)}</span>
                          {p.venue && <span className="inline-flex items-center gap-1"><MapPin size={12} /> {p.venue}</span>}
                          {p.audience && <span className="inline-flex items-center gap-1"><Users size={12} /> {p.audience}</span>}
                          {cost > 0 && <span className="inline-flex items-center gap-1"><Wallet size={12} /> {money(cost, cur)}</span>}
                        </p>
                        {p.objective && <p className="mt-2 text-sm">{p.objective}</p>}
                      </div>
                      {!reviewingProgs && plan.status !== "SUBMITTED" && plan.status !== "DRAFT" && <span className={`chip ${d.cls}`}>{d.label}</span>}
                    </div>
                    {!reviewingProgs && (p.suggestedDate || p.decisionNote) && (
                      <p className="mt-2 rounded-lg bg-canvas p-2.5 text-sm">
                        {p.suggestedDate && <>Suggested date: <b>{date(p.suggestedDate)}</b>. </>}
                        {p.decisionNote}
                      </p>
                    )}
                    {reviewingProgs && p.decision === "PENDING" && p.decisionNote && <YouAsked note={p.decisionNote} />}
                    {reviewingProgs && (
                      <ProgrammeReview key={p.decision} prog={{ id: p.id, decision: p.decision, suggestedDate: iso(p.suggestedDate) || null, decisionNote: p.decision === "PENDING" ? null : p.decisionNote }} />
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <h2 className="flex items-center gap-2 font-bold"><Wallet size={17} /> Budget</h2>
              {plan.status === "IN_REVIEW" && plan.budgetLines.length > 0 && <span className="text-xs text-muted">{t.decided} of {t.total} reviewed</span>}
            </div>
            {plan.budgetLines.length === 0 && <p className="px-5 py-6 text-sm text-muted">No budget lines.</p>}
            <ul className="divide-y divide-line">
              {plan.budgetLines.map((l) => {
                const approved = lineApproved(l);
                const d = LINE_DECISION[l.decision]!;
                return (
                  <li key={l.id} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold">{l.description}</p>
                        <p className="text-xs text-muted">{l.programme?.title ?? "General"} · {BUDGET_CATEGORIES[l.category] ?? l.category}</p>
                      </div>
                      <div className="text-right">
                        <p className={`font-bold tabular-nums ${approved != null && approved !== l.requested ? "text-muted line-through decoration-1" : ""}`}>{money(l.requested, cur)}</p>
                        {approved != null && approved !== l.requested && <p className="font-bold tabular-nums text-amber-700">{money(approved, cur)}</p>}
                        {!reviewingBudget && plan.status !== "SUBMITTED" && plan.status !== "DRAFT" && <span className={`chip mt-1 ${l.adjustedAmount != null ? "bg-violet-50 text-violet-700" : d.cls}`}>{l.adjustedAmount != null ? "Changed after review" : d.label}</span>}
                      </div>
                    </div>
                    {!reviewingBudget && l.decisionNote && <p className="mt-1.5 text-sm text-muted">{l.decisionNote}</p>}
                    {reviewingBudget && l.decision === "PENDING" && l.decisionNote && <YouAsked note={l.decisionNote} />}
                    {reviewingBudget && <BudgetLineReview key={l.decision} line={{ ...l, decisionNote: l.decision === "PENDING" ? null : l.decisionNote }} currency={cur} />}
                  </li>
                );
              })}
            </ul>
            {plan.budgetLines.length > 0 && (
              <div className="flex items-center justify-between bg-brand-50/60 px-5 py-3.5 text-sm">
                <span className="font-semibold text-muted">Requested {money(t.requested, cur)}</span>
                <span className="text-base font-extrabold tabular-nums">Approved {t.decided ? money(t.approved, cur) : "—"}</span>
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          {(reviewingBudget || reviewingProgs) && (reviewsAsAdmin(user, "BUDGET") || reviewsAsAdmin(user, "PROGRAMME")) && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
              You&apos;re reviewing as an <b>administrator</b> on behalf of the {[reviewingBudget && reviewsAsAdmin(user, "BUDGET") && "Finance", reviewingProgs && reviewsAsAdmin(user, "PROGRAMME") && "Programmes"].filter(Boolean).join(" and ")} {reviewingBudget && reviewingProgs && reviewsAsAdmin(user, "BUDGET") && reviewsAsAdmin(user, "PROGRAMME") ? "Committees" : "Committee"}.
            </p>
          )}

          {reviewingBudget && (
            <section className="card space-y-3 p-5">
              <h2 className="font-bold">Finance Committee</h2>
                            <div className="h-2 overflow-hidden rounded-full bg-brand-50"><div className="h-full rounded-full bg-[#2a9d8f]" style={{ width: `${(t.decided / t.total) * 100}%` }} /></div>
              <p className="text-xs text-muted">{t.decided} of {t.total} lines decided · approved so far {money(t.approved, cur)}</p>
              {t.decided + lineQueries < t.total && (
                <form action={approveRemainingLines}>
                  <input type="hidden" name="planId" value={plan.id} />
                  <SubmitButton className="btn-ghost w-full text-sm" confirm="Approve all the remaining items as requested?">Approve the rest as requested</SubmitButton>
                </form>
              )}
              {t.complete && <CompleteReviewButton planId={plan.id} kind="BUDGET" ready label="Complete budget review" />}
              {!t.complete && !lineQueries && <CompleteReviewButton planId={plan.id} kind="BUDGET" ready={false} label="Complete budget review" />}
              <ReturnPlan planId={plan.id} kind="BUDGET" queries={lineQueries} />
            </section>
          )}

          {reviewingProgs && (
            <section className="card space-y-3 p-5">
              <h2 className="font-bold">Programmes Committee</h2>
                            <div className="h-2 overflow-hidden rounded-full bg-brand-50"><div className="h-full rounded-full bg-[#2a9d8f]" style={{ width: `${(progsDecided / plan.programmes.length) * 100}%` }} /></div>
              <p className="text-xs text-muted">{progsDecided} of {plan.programmes.length} programmes reviewed</p>
              {progsDecided + progQueries < plan.programmes.length && (
                <form action={recommendRemainingProgrammes}>
                  <input type="hidden" name="planId" value={plan.id} />
                  <SubmitButton className="btn-ghost w-full text-sm" confirm="Recommend all the remaining items?">Recommend the rest</SubmitButton>
                </form>
              )}
              {!progQueries && <CompleteReviewButton planId={plan.id} kind="PROGRAMME" ready={progsDecided === plan.programmes.length} label="Complete programme review" />}
              <ReturnPlan planId={plan.id} kind="PROGRAMME" queries={progQueries} />
            </section>
          )}

          {position && plan.budgetLines.length > 0 && (
            <section className="card space-y-3 p-5">
              <h2 className="font-bold">Budget so far</h2>
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="text-muted">Allocated</dt><dd className="font-semibold tabular-nums">{money(t.approved, cur)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Taken</dt><dd className="font-semibold tabular-nums">{money(position.taken, cur)}</dd></div>
                <div className={`flex justify-between ${t.approved < position.taken ? "text-rose-700" : ""}`}><dt>{t.approved < position.taken ? "Over by" : "Left"}</dt><dd className="font-bold tabular-nums">{money(Math.abs(t.approved - position.taken), cur)}</dd></div>
              </dl>
              {mayAdjust && <AdjustBudget planId={plan.id} currency={cur} taken={position.taken} lines={plan.budgetLines.map((l) => ({ id: l.id, description: l.description, amount: lineApproved(l) ?? 0 }))} />}
            </section>
          )}

          <section className="card p-5">
            <h2 className="mb-4 flex items-center gap-2 font-bold"><MessageSquare size={17} /> Timeline</h2>
            <ol className="relative space-y-4 border-l-2 border-line pl-5">
              {plan.notes.map((n) => (
                <li key={n.id} className="relative">
                  <span className={`absolute -left-[27px] top-1 h-3 w-3 rounded-full ring-4 ring-white ${n.action.startsWith("RETURNED") ? "bg-sky-500" : n.action === "COMMENT" ? "bg-slate-400" : "bg-[#2a9d8f]"}`} />
                  <p className="text-sm"><b>{n.userId ? nameOf(n.userId) : "StewardFlow"}</b> <span className="text-muted">{NOTE_TEXT[n.action] ?? n.action.toLowerCase()}</span></p>
                  {n.note && <p className={`mt-1 whitespace-pre-line break-words text-sm ${n.action === "COMMENT" ? "rounded-xl bg-canvas p-2.5" : "text-muted"}`}>{n.note}</p>}
                  <p className="text-[11px] text-muted/80">{ago(n.createdAt)}</p>
                </li>
              ))}
            </ol>
            <form action={addPlanComment} className="mt-5 flex gap-2">
              <input type="hidden" name="planId" value={plan.id} />
              <input name="note" className="input" placeholder="Add a comment…" required />
              <SubmitButton className="btn-secondary">Post</SubmitButton>
            </form>
          </section>
        </aside>
      </div>
    </>
  );
}
