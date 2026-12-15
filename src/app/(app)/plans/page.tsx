import Link from "next/link";
import { ClipboardList, ArrowRight, Inbox } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { money, date } from "@/lib/format";
import { approverIds, canReview, dueInfo, officerDepartments, planTotals, seesAllPlanning } from "@/lib/planning";
import { Empty, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { DueChip, PlanStatus } from "@/components/plans/chips";
import { startPlan } from "./actions";
import { RowLink } from "@/components/RowLink";

export const metadata = { title: "Budget & Programmes" };

export default async function Plans({ searchParams }: { searchParams: Promise<{ cycle?: string }> }) {
  const user = await requireUser();
  const org = await requireOrg();
  const sp = await searchParams;
  const cycles = await db.cycle.findMany({ where: { kind: "PLAN" }, orderBy: [{ year: "desc" }, { createdAt: "desc" }] });
  const cycle = cycles.find((c) => c.id === sp.cycle) ?? cycles.find((c) => c.status === "OPEN") ?? cycles[0];

  if (!cycle) {
    return (
      <>
        <PageHeader title="Budget & Programmes" />
        <div className="card">
          <Empty title="No planning cycle yet" icon={ClipboardList}>
            {user.isAdmin ? <Link href="/admin/cycles" className="font-semibold text-brand-600 underline">Open one in Planning cycles</Link> : "An administrator will open the next one."}
          </Empty>
        </div>
      </>
    );
  }

  const [plans, myDepts, allDepts] = await Promise.all([
    db.deptPlan.findMany({
      where: { cycleId: cycle.id },
      include: { department: true, preparedBy: true, budgetLines: true, _count: { select: { programmes: true } }, programmes: { select: { decision: true } } },
    }),
    officerDepartments(user),
    db.department.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
  ]);
  const byDept = new Map(plans.map((p) => [p.departmentId, p]));
  const due = (p?: { submittedAt: Date | null }) => dueInfo(cycle.dueAt, p?.submittedAt);

  // What's waiting on this person
  const waiting: { plan: (typeof plans)[number]; why: string }[] = [];
  const [budgetReviewer, programmeReviewer] = await Promise.all([canReview(user, "BUDGET"), canReview(user, "PROGRAMME")]);
  for (const p of plans) {
    if (p.status === "SUBMITTED" && (await approverIds(p.departmentId, p.preparedById)).includes(user.id)) waiting.push({ plan: p, why: "Your approval" });
    if (p.status === "IN_REVIEW") {
      if (!p.budgetReviewedAt && p.budgetLines.length && budgetReviewer) waiting.push({ plan: p, why: "Budget review" });
      if (!p.programmesReviewedAt && p._count.programmes && programmeReviewer) waiting.push({ plan: p, why: "Programme review" });
    }
  }

  const visibleDepts = seesAllPlanning(user)
    ? allDepts
    : allDepts.filter((d) => user.departmentIds.includes(d.id) || user.elderDepartmentIds.includes(d.id));
  const finalTotal = plans.filter((p) => p.status === "FINALIZED").reduce((s, p) => s + planTotals(p.budgetLines).approved, 0);
  const requestedTotal = plans.filter((p) => p.status !== "DRAFT").reduce((s, p) => s + planTotals(p.budgetLines).requested, 0);

  return (
    <>
      <PageHeader
        title="Budget & Programmes"
        subtitle={<span className="flex flex-wrap items-center gap-2">{cycle.title} <DueChip info={dueInfo(cycle.dueAt)} /></span>}
        actions={
          cycles.length > 1 ? (
            <form className="flex gap-2">
              <select name="cycle" defaultValue={cycle.id} className="input !w-auto">
                {cycles.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
              <button className="btn-secondary">Show</button>
            </form>
          ) : null
        }
      />

      {myDepts.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">Your departments</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {myDepts.map((d) => {
              const p = byDept.get(d.id);
              return (
                <div key={d.id} className="card flex flex-col p-5" style={{ boxShadow: `inset 4px 0 0 ${d.color}` }}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold">{d.name}</p>
                    {p ? <PlanStatus status={p.status} /> : <PlanStatus status="MISSING" />}
                  </div>
                  {p ? (
                    <p className="mt-1 text-sm text-muted">
                      {p._count.programmes} programmes · {money(planTotals(p.budgetLines).requested, org.currency)}
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-muted">Not started</p>
                  )}
                  <div className="mt-4 flex items-center justify-between gap-2">
                    <DueChip info={due(p)} />
                    {p ? (
                      <Link href={`/plans/${p.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600">
                        {["DRAFT", "RETURNED"].includes(p.status) ? "Continue" : "Open"} <ArrowRight size={15} />
                      </Link>
                    ) : cycle.status === "OPEN" ? (
                      <form action={startPlan}>
                        <input type="hidden" name="cycleId" value={cycle.id} />
                        <input type="hidden" name="departmentId" value={d.id} />
                        <SubmitButton className="btn-primary !py-1.5 text-sm" confirm="Start a plan for this department?">Start plan</SubmitButton>
                      </form>
                    ) : (
                      <span className="text-xs text-muted">Cycle closed</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {waiting.length > 0 && (
        <section className="card mb-8 overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
            <Inbox size={17} className="text-brand-600" />
            <h2 className="font-bold">Waiting for you</h2>
          </div>
          <ul className="divide-y divide-line">
            {waiting.map(({ plan, why }) => (
              <li key={plan.id + why}>
                <Link href={`/plans/${plan.id}`} className="flex items-center gap-3 px-5 py-3.5 hover:bg-brand-50/40">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: plan.department.color }} />
                  <span className="flex-1 font-semibold">{plan.department.name}</span>
                  <span className="chip bg-brand-50 text-brand-700">{why}</span>
                  <ArrowRight size={16} className="text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <h2 className="font-bold">All departments</h2>
          {seesAllPlanning(user) && (
            <p className="text-sm text-muted">
              Requested <b className="text-ink">{money(requestedTotal, org.currency)}</b> · Approved <b className="text-ink">{money(finalTotal, org.currency)}</b>
            </p>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="bg-brand-50/40">
              <tr><th className="th">Department</th><th className="th">Status</th><th className="th text-right">Programmes</th><th className="th text-right">Requested</th><th className="th text-right">Approved</th><th className="th">Submitted</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visibleDepts.map((d) => {
                const p = byDept.get(d.id);
                const t = p ? planTotals(p.budgetLines) : null;
                const row = (
                  <>
                    <td className="td font-semibold"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />{d.name}</td>
                    <td className="td"><PlanStatus status={p?.status ?? "MISSING"} /></td>
                    <td className="td text-right tabular-nums">{p?._count.programmes ?? "—"}</td>
                    <td className="td text-right tabular-nums">{t ? money(t.requested, org.currency) : "—"}</td>
                    <td className="td text-right font-bold tabular-nums">{p?.status === "FINALIZED" && t ? money(t.approved, org.currency) : "—"}</td>
                    <td className="td whitespace-nowrap text-sm">
                      {p?.submittedAt ? <span className={dueInfo(cycle.dueAt, p.submittedAt).tone === "amber" ? "text-amber-700" : "text-muted"}>{date(p.submittedAt)}</span> : <DueChip info={due()} />}
                    </td>
                  </>
                );
                return p ? (
                  <RowLink key={d.id} href={`/plans/${p.id}`} className="hover:bg-brand-50/40">{row}</RowLink>
                ) : (
                  <tr key={d.id}>{row}</tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
