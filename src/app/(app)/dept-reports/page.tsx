import Link from "next/link";
import { FileBarChart2, ArrowRight, Inbox } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { date } from "@/lib/format";
import { approverIds, dueInfo, myPlanningDepartments, officerDepartments, reportDepartmentIds, seesAllPlanning } from "@/lib/planning";
import { Empty, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { RowLink } from "@/components/RowLink";
import { DueChip, PlanStatus } from "@/components/plans/chips";
import { startReport } from "./actions";

export const metadata = { title: "Departmental reports" };

export default async function DeptReports({ searchParams }: { searchParams: Promise<{ cycle?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const cycles = await db.cycle.findMany({ where: { kind: "REPORT" }, orderBy: [{ periodStart: "desc" }] });
  // a finished period you still owe a report for comes first (e.g. Q4, while Q1 is already open)
  const now = new Date();
  let owed: (typeof cycles)[number] | undefined;
  if (!sp.cycle && user.terms.length) {
    for (const c of cycles.filter((x) => x.status === "OPEN" && x.periodEnd < now).slice(0, 2)) {
      const ids = await reportDepartmentIds(user, c);
      if (ids.length && (await db.deptReport.count({ where: { cycleId: c.id, departmentId: { in: ids }, status: { in: ["SUBMITTED", "APPROVED"] } } })) < ids.length) { owed = c; break; }
    }
  }
  const cycle = cycles.find((c) => c.id === sp.cycle) ?? owed ?? cycles.find((c) => c.status === "OPEN" && c.periodStart <= now) ?? cycles.find((c) => c.status === "OPEN") ?? cycles[0];
  if (!cycle) {
    return (
      <>
        <PageHeader title="Departmental reports" />
        <div className="card">
          <Empty title="No reporting period yet" icon={FileBarChart2}>
            {user.isAdmin ? <Link href="/admin/cycles" className="font-semibold text-brand-600 underline">Set them up in Planning cycles</Link> : "An administrator will open the next one."}
          </Empty>
        </div>
      </>
    );
  }
  const [reports, myDepts, allDepts] = await Promise.all([
    db.deptReport.findMany({ where: { cycleId: cycle.id }, include: { department: true, preparedBy: true } }),
    officerDepartments(user, cycle),
    db.department.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
  ]);
  const byDept = new Map(reports.map((r) => [r.departmentId, r]));
  const waiting = [];
  for (const r of reports) if (r.status === "SUBMITTED" && (await approverIds(r.departmentId, r.preparedById, cycle)).includes(user.id)) waiting.push(r);
  const visible = seesAllPlanning(user) ? allDepts : allDepts.filter((d) => myPlanningDepartments(user).includes(d.id));
  const submitted = reports.filter((r) => r.submittedAt).length;

  return (
    <>
      <PageHeader
        title="Departmental reports"
        subtitle={<span className="flex flex-wrap items-center gap-2">{cycle.title} · {date(cycle.periodStart)} – {date(cycle.periodEnd)} <DueChip info={dueInfo(cycle.dueAt)} /></span>}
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
              const r = byDept.get(d.id);
              return (
                <div key={d.id} className="card flex flex-col p-5" style={{ boxShadow: `inset 4px 0 0 ${d.color}` }}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold">{d.name}</p>
                    <PlanStatus status={r?.status ?? "MISSING"} />
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2">
                    <DueChip info={dueInfo(cycle.dueAt, r?.submittedAt)} />
                    {r ? (
                      <Link href={`/dept-reports/${r.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600">
                        {["DRAFT", "RETURNED"].includes(r.status) ? "Continue" : "Open"} <ArrowRight size={15} />
                      </Link>
                    ) : cycle.status === "OPEN" ? (
                      <form action={startReport}>
                        <input type="hidden" name="cycleId" value={cycle.id} />
                        <input type="hidden" name="departmentId" value={d.id} />
                        <SubmitButton className="btn-primary !py-1.5 text-sm" confirm="Start a report for this department?">Start report</SubmitButton>
                      </form>
                    ) : (
                      <span className="text-xs text-muted">Period closed</span>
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
          <div className="flex items-center gap-2 border-b border-line px-5 py-3.5"><Inbox size={17} className="text-brand-600" /><h2 className="font-bold">Waiting for your approval</h2></div>
          <ul className="divide-y divide-line">
            {waiting.map((r) => (
              <li key={r.id}>
                <Link href={`/dept-reports/${r.id}`} className="flex items-center gap-3 px-5 py-3.5 hover:bg-brand-50/40">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: r.department.color }} />
                  <span className="flex-1 font-semibold">{r.department.name}</span>
                  <span className="text-sm text-muted">by {r.preparedBy.name}</span>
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
          <p className="text-sm text-muted">{submitted} of {visible.length} submitted</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px]">
            <thead className="bg-brand-50/40"><tr><th className="th">Department</th><th className="th">Status</th><th className="th">Prepared by</th><th className="th">Submitted</th></tr></thead>
            <tbody className="divide-y divide-line">
              {visible.map((d) => {
                const r = byDept.get(d.id);
                const cells = (
                  <>
                    <td className="td font-semibold"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />{d.name}</td>
                    <td className="td"><PlanStatus status={r?.status ?? "MISSING"} /></td>
                    <td className="td text-muted">{r?.preparedBy.name ?? "—"}</td>
                    <td className="td"><DueChip info={dueInfo(cycle.dueAt, r?.submittedAt)} /></td>
                  </>
                );
                return r ? <RowLink key={d.id} href={`/dept-reports/${r.id}`} className="hover:bg-brand-50/40">{cells}</RowLink> : <tr key={d.id}>{cells}</tr>;
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
