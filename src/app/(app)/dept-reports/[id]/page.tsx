import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageSquare, Printer } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { ago, date } from "@/lib/format";
import { approverIds, canSeeDepartment, dueInfo, isOfficerOf, periodFinancials, programmesInPeriod } from "@/lib/planning";
import { parseAnswers, requiredList } from "@/lib/report-template";
import { PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { DueChip, PlanStatus } from "@/components/plans/chips";
import { ApproveOrReturn } from "@/components/plans/ReviewControls";
import { ReportEditor } from "@/components/reports/ReportEditor";
import { ReportBody } from "@/components/reports/ReportBody";
import { addPlanComment } from "../../plans/actions";
import { elderDecideReport } from "../actions";

export const metadata = { title: "Departmental report" };

const NOTE_TEXT: Record<string, string> = {
  CREATED: "started the report", EDITED: "saved changes", SUBMITTED: "submitted for approval",
  APPROVED: "approved and filed the report", RETURNED: "returned for changes", COMMENT: "commented",
};

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const org = await requireOrg();
  const { id } = await params;
  const rep = await db.deptReport.findUnique({
    where: { id },
    include: {
      cycle: true, department: true, preparedBy: true,
      updates: { include: { programme: true } },
      notes: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!rep || !canSeeDepartment(user, rep.departmentId)) notFound();

  const answers = parseAnswers(rep.answers);
  const [progs, financials] = await Promise.all([
    programmesInPeriod(rep.departmentId, rep.cycle.periodStart, rep.cycle.periodEnd),
    periodFinancials(rep.departmentId, rep.cycle.periodStart, rep.cycle.periodEnd, rep.cycle.periodStart.getFullYear()),
  ]);
  const editable = isOfficerOf(user, rep.departmentId) && ["DRAFT", "RETURNED"].includes(rep.status) && rep.cycle.status === "OPEN";
  const iApprove = rep.status === "SUBMITTED" && (await approverIds(rep.departmentId, rep.preparedById)).includes(user.id);
  const people = await db.user.findMany({
    where: { id: { in: [...new Set([...rep.notes.map((n) => n.userId), rep.elderById].filter(Boolean) as string[])] } },
    select: { id: true, name: true },
  });
  const nameOf = (uid: string | null) => people.find((p) => p.id === uid)?.name ?? "StewardFlow";

  return (
    <>
      <PageHeader
        back={{ href: `/dept-reports?cycle=${rep.cycleId}`, label: "Departmental reports" }}
        title={rep.department.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {rep.cycle.title} · {date(rep.cycle.periodStart)} – {date(rep.cycle.periodEnd)} <PlanStatus status={rep.status} />
            <DueChip info={dueInfo(rep.cycle.dueAt, rep.submittedAt)} />
          </span>
        }
        actions={!editable ? <Link href={`/print/report/${rep.id}`} target="_blank" className="btn-secondary"><Printer size={16} /> Print</Link> : undefined}
      />
      {rep.status === "RETURNED" && rep.elderComment && (
        <div className="mb-6 rounded-2xl bg-sky-50 p-4 text-sm text-sky-900 ring-1 ring-sky-200">
          <b>Returned by {nameOf(rep.elderById)}:</b> {rep.elderComment}
        </div>
      )}

      {editable ? (
        <ReportEditor
          reportId={rep.id}
          required={requiredList(rep.cycle)}
          answers={answers}
          currency={org.currency}
          financials={financials}
          programmes={progs.map((p) => {
            const u = rep.updates.find((x) => x.programmeId === p.id);
            return {
              id: p.id, title: p.title, when: p.when ? p.when.toISOString() : null, budget: p.budget,
              status: u?.status ?? (p.when && p.when < new Date() ? "DONE" : "UPCOMING"),
              attendance: u?.attendance != null ? String(u.attendance) : "",
              actualCost: u?.actualCost != null ? String(u.actualCost) : "",
              note: u?.note ?? "",
            };
          })}
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <div className="min-w-0">
            <ReportBody answers={answers} updates={rep.updates} financials={financials} currency={org.currency} />
          </div>
          <aside className="space-y-6">
            {iApprove && (
              <ApproveOrReturn idName="reportId" id={rep.id} action={elderDecideReport} approveLabel="Approve and file" note="Approved reports are filed with your signature." />
            )}
            <section className="card space-y-1 p-5 text-sm">
              <p><span className="text-muted">Prepared by</span> <b>{rep.preparedBy.name}</b>{rep.submittedAt && <> · {date(rep.submittedAt)}</>}</p>
              {rep.elderAt && rep.status === "APPROVED" && <p><span className="text-muted">Approved by</span> <b>{nameOf(rep.elderById)}</b> · {date(rep.elderAt)}</p>}
            </section>
            <section className="card p-5">
              <h2 className="mb-4 flex items-center gap-2 font-bold"><MessageSquare size={17} /> Timeline</h2>
              <ol className="relative space-y-4 border-l-2 border-line pl-5">
                {rep.notes.map((n) => (
                  <li key={n.id} className="relative">
                    <span className={`absolute -left-[27px] top-1 h-3 w-3 rounded-full ring-4 ring-white ${n.action === "RETURNED" ? "bg-sky-500" : n.action === "COMMENT" ? "bg-slate-400" : "bg-[#2a9d8f]"}`} />
                    <p className="text-sm"><b>{nameOf(n.userId)}</b> <span className="text-muted">{NOTE_TEXT[n.action] ?? n.action.toLowerCase()}</span></p>
                    {n.note && <p className="mt-1 text-sm text-muted">{n.note}</p>}
                    <p className="text-[11px] text-muted/80">{ago(n.createdAt)}</p>
                  </li>
                ))}
              </ol>
              <form action={addPlanComment} className="mt-5 flex gap-2">
                <input type="hidden" name="reportId" value={rep.id} />
                <input name="note" className="input" placeholder="Add a comment…" required />
                <SubmitButton className="btn-secondary">Post</SubmitButton>
              </form>
            </section>
          </aside>
        </div>
      )}
    </>
  );
}
