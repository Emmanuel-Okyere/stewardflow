import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { date, money } from "@/lib/format";
import { BUDGET_CATEGORIES, canSeeDepartment, lineApproved, planTotals } from "@/lib/planning";
import { PaperShell, SignOff } from "@/components/forms/PaperShell";

export const metadata = { title: "Budget & Programmes" };

const REC: Record<string, string> = { PENDING: "—", QUERY: "Query", RECOMMENDED: "Recommended", RESCHEDULED: "Move date", NOT_RECOMMENDED: "Not recommended" };

export default async function PrintPlan({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const org = await requireOrg();
  const { id } = await params;
  const plan = await db.deptPlan.findUnique({
    where: { id },
    include: {
      cycle: true, department: true, preparedBy: true,
      programmes: { orderBy: { plannedDate: "asc" }, include: { budgetLines: true } },
      budgetLines: { orderBy: { sortOrder: "asc" }, include: { programme: { select: { title: true } } } },
    },
  });
  if (!plan || !canSeeDepartment(user, plan.departmentId)) notFound();
  const ids = [plan.elderById, plan.budgetReviewedById, plan.programmesReviewedById].filter(Boolean) as string[];
  const signers = await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, signatureKey: true } });
  const who = (id: string | null) => signers.find((u) => u.id === id) ?? null;
  const elder = who(plan.elderById);
  const fin = plan.budgetReviewedAt ? who(plan.budgetReviewedById) : null;
  const prog = plan.programmesReviewedAt ? who(plan.programmesReviewedById) : null;
  const t = planTotals(plan.budgetLines);
  const fmt = (n: number) => money(n, org.currency);
  const reviewed = ["IN_REVIEW", "FINALIZED"].includes(plan.status);
  return (
    <PaperShell back={`/plans/${plan.id}`} org={org} title={`${plan.cycle.title}`}>
      <dl className="mb-4 grid grid-cols-[130px_1fr] gap-y-1">
        <dt>Department:</dt><dd className="text-[#1b2a6b]">{plan.department.name}</dd>
        <dt>Prepared by:</dt><dd className="text-[#1b2a6b]">{plan.preparedBy.name}</dd>
        <dt>Status:</dt><dd className="text-[#1b2a6b]">{plan.status === "FINALIZED" ? "Final (reviewed by committees)" : plan.status === "IN_REVIEW" ? "In committee review" : plan.status === "SUBMITTED" ? "In committee review" : plan.status === "RETURNED" ? "Returned for changes" : "Draft"}</dd>
      </dl>
      {plan.objectives && (<><h2 className="mt-4 font-bold uppercase">Objectives</h2><p className="whitespace-pre-wrap">{plan.objectives}</p></>)}

      <h2 className="mb-1.5 mt-5 font-bold uppercase">Programmes</h2>
      <table className="w-full border border-black/40 text-[12px]">
        <thead className="bg-black/5"><tr><th className="px-2 py-1 text-left">#</th><th className="px-2 py-1 text-left">Programme</th><th className="px-2 py-1 text-left">Date</th><th className="px-2 py-1 text-right">Cost</th>{reviewed && <th className="px-2 py-1 text-left">Committee</th>}</tr></thead>
        <tbody>
          {plan.programmes.map((p, i) => (
            <tr key={p.id} className="border-t border-black/20 align-top">
              <td className="px-2 py-1">{i + 1}</td>
              <td className="px-2 py-1">{p.title}{p.venue && <span className="text-black/60"> · {p.venue}</span>}</td>
              <td className="whitespace-nowrap px-2 py-1">{date(p.plannedDate)}</td>
              <td className="px-2 py-1 text-right tabular-nums">{fmt(p.budgetLines.reduce((a, l) => a + l.requested, 0))}</td>
              {reviewed && <td className="px-2 py-1">{REC[p.decision]}{p.suggestedDate ? ` (${date(p.suggestedDate)})` : ""}</td>}
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="mb-1.5 mt-5 font-bold uppercase">Budget</h2>
      <table className="w-full border border-black/40 text-[12px]">
        <thead className="bg-black/5"><tr><th className="px-2 py-1 text-left">Item</th><th className="px-2 py-1 text-left">Category</th><th className="px-2 py-1 text-right">Requested</th>{reviewed && <th className="px-2 py-1 text-right">Approved</th>}</tr></thead>
        <tbody>
          {plan.budgetLines.map((l) => (
            <tr key={l.id} className="border-t border-black/20">
              <td className="px-2 py-1">{l.description}{l.programme && <span className="text-black/60"> · {l.programme.title}</span>}</td>
              <td className="px-2 py-1">{BUDGET_CATEGORIES[l.category]}</td>
              <td className="px-2 py-1 text-right tabular-nums">{fmt(l.requested)}</td>
              {reviewed && <td className="px-2 py-1 text-right tabular-nums">{lineApproved(l) != null ? fmt(lineApproved(l)!) : "—"}</td>}
            </tr>
          ))}
          <tr className="border-t border-black/40 font-bold">
            <td className="px-2 py-1" colSpan={2}>Total</td>
            <td className="px-2 py-1 text-right tabular-nums">{fmt(t.requested)}</td>
            {reviewed && <td className="px-2 py-1 text-right tabular-nums">{t.decided ? fmt(t.approved) : "—"}</td>}
          </tr>
        </tbody>
      </table>

      <SignOff
        people={[
          { label: "Prepared by", name: plan.preparedBy.name, signatureKey: plan.preparedBy.signatureKey, at: plan.submittedAt },
          ...(plan.elderSignatureKey ? [{ label: "Elder in Charge", name: elder?.name ?? null, signatureKey: plan.elderSignatureKey, at: plan.elderAt }] : []),
          ...(plan.budgetLines.length ? [{ label: "Finance Committee", name: fin?.name ?? null, signatureKey: fin?.signatureKey ?? null, at: fin ? plan.budgetReviewedAt : null }] : []),
          ...(plan.programmes.length ? [{ label: "Programmes Committee", name: prog?.name ?? null, signatureKey: prog?.signatureKey ?? null, at: prog ? plan.programmesReviewedAt : null }] : []),
        ]}
      />
    </PaperShell>
  );
}
