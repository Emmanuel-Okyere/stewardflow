import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canViewRequest } from "@/lib/access";
import { recordView } from "@/lib/workflow";
import { requireOrg } from "@/lib/org";
import { awaitingAck, DOC_INFO, printableDocs, requestDocs, type DocKind } from "@/lib/documents";
import { PrintButton } from "@/components/PrintButton";
import { SummarySheet } from "@/components/forms/SummarySheet";
import { PaperForm } from "@/components/forms/PaperForms";

export const metadata = { title: "Print" };

export default async function PrintPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ doc?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { doc } = await searchParams;
  if (!(await canViewRequest(user, id))) notFound();
  await recordView(id, user.id);
  const org = await requireOrg();
  const r = await db.request.findUniqueOrThrow({
    where: { id },
    include: {
      type: true, department: true, requester: true,
      lineItems: { orderBy: { sortOrder: "asc" } },
      approvals: { orderBy: { order: "asc" }, include: { actedBy: true } },
      attachments: true,
      settleAccount: true,
      forDepartment: true,
      splits: { include: { account: true }, orderBy: { amount: "desc" } },
    },
  });

  // Once issued, the form kind is fixed; before that it follows the current amount
  const docs: DocKind[] = printableDocs(r, { voucherLimit: org.voucherLimit, sdaThreshold: org.sdaThreshold });
  const selected = doc && docs.includes(doc as DocKind) ? [doc as DocKind] : doc === "summary" || !docs.length ? [] : docs;
  const tabs: [string, string][] = [
    ...(docs.length ? ([["", "All forms"]] as [string, string][]) : []),
    ...docs.map((d) => [d, DOC_INFO[d].short] as [string, string]),
    ["summary", "Summary"],
  ];
  const active = doc && tabs.some(([v]) => v === doc) ? doc : docs.length ? "" : "summary";
  // a copy for someone without an account to sign by hand
  const formToSign = doc === "SIGN" && awaitingAck(r) && r.signVia === "PAPER" ? requestDocs(r, org).find((k) => k !== "REQ") : undefined;
  const toSign = formToSign ? { name: r.signName ?? "", phone: r.signPhone ?? "", witness: r.signById ? (await db.user.findUnique({ where: { id: r.signById }, select: { name: true } }))?.name ?? "" : "" } : undefined;
  const formOrg = { name: org.name, letterhead: org.letterhead, logoKey: org.logoKey, currency: org.currency };

  return (
    <div className="min-h-dvh bg-canvas py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4; margin: 10mm; } @media print { .paper-sheet { break-after: page; padding: 0 !important; } .paper-sheet:last-child { break-after: auto; } }`}</style>
      <div className="no-print mx-auto mb-5 flex max-w-[210mm] flex-wrap items-center gap-3 px-4">
        <Link href={`/requests/${r.id}`} className="text-sm font-semibold text-brand-600">← Back</Link>
        {formToSign ? <p className="flex-1 text-sm font-semibold">For {r.signName} to sign</p> : <nav className="flex flex-1 flex-wrap gap-1 rounded-xl bg-white p-1 shadow-sm">
          {tabs.map(([v, l]) => (
            <Link
              key={l}
              href={v ? `/print/${r.id}?doc=${v}` : `/print/${r.id}`}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${active === v ? "bg-brand-600 text-white" : "text-muted hover:bg-brand-50"}`}
            >
              {l}
            </Link>
          ))}
        </nav>}
        <PrintButton />
      </div>
      <div className="px-3 print:px-0">
        {formToSign ? <PaperForm kind={formToSign} r={r} org={formOrg} toSign={toSign} /> : selected.length
          ? selected.map((d) => <PaperForm key={d} kind={d} r={r} org={formOrg} />)
          : <SummarySheet r={r} org={org} user={user} />}
      </div>
    </div>
  );
}
