import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { date } from "@/lib/format";
import { canSeeDepartment, periodFinancials } from "@/lib/planning";
import { parseAnswers } from "@/lib/report-template";
import { ReportBody } from "@/components/reports/ReportBody";
import { PaperShell, SignOff } from "@/components/forms/PaperShell";

export const metadata = { title: "Departmental report" };

export default async function PrintReport({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const org = await requireOrg();
  const { id } = await params;
  const rep = await db.deptReport.findUnique({
    where: { id },
    include: { cycle: true, department: true, preparedBy: true, updates: { include: { programme: true } } },
  });
  if (!rep || !canSeeDepartment(user, rep.departmentId)) notFound();
  const elder = rep.elderById ? await db.user.findUnique({ where: { id: rep.elderById }, select: { name: true } }) : null;
  const financials = await periodFinancials(rep.departmentId, rep.cycle.periodStart, rep.cycle.periodEnd, rep.cycle.periodStart.getFullYear());
  const approved = rep.status === "APPROVED";
  return (
    <PaperShell back={`/dept-reports/${rep.id}`} org={org} title={`Departmental Report – ${rep.cycle.title.replace(/ report$/i, "")}`}>
      <dl className="mb-4 grid grid-cols-[150px_1fr] gap-y-1">
        <dt>Reporting period:</dt><dd className="text-[#1b2a6b]">{date(rep.cycle.periodStart)} – {date(rep.cycle.periodEnd)}</dd>
        <dt>Department:</dt><dd className="text-[#1b2a6b]">{rep.department.name}</dd>
        <dt>Departmental leader:</dt><dd className="text-[#1b2a6b]">{rep.preparedBy.name}</dd>
        <dt>Date presented:</dt><dd className="text-[#1b2a6b]">{date(rep.submittedAt)}</dd>
      </dl>
      {!approved && <p className="mb-3 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800 print:border print:border-amber-300">Not yet approved</p>}
      <ReportBody answers={parseAnswers(rep.answers)} updates={rep.updates} financials={financials} currency={org.currency} paper />
      <p className="mt-8">Respectfully submitted,</p>
      <SignOff
        people={[
          { label: "Departmental Leader", name: rep.preparedBy.name, signatureKey: rep.preparerSignatureKey, at: rep.submittedAt },
          { label: "Elder in Charge", name: approved ? elder?.name ?? null : null, signatureKey: approved ? rep.elderSignatureKey : null, at: approved ? rep.elderAt : null },
        ]}
      />
    </PaperShell>
  );
}
