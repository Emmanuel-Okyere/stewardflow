import { Church } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { fileUrl } from "@/lib/storage";
import { accountsLabel, date, deptLabel, money, plural } from "@/lib/format";

const DECISION: Record<string, string> = { APPROVED: "Approved", REJECTED: "Declined", RETURNED: "Returned", SKIPPED: "Not required", PENDING: "Pending", WAITING: "Pending" };

export type PrintRequest = Prisma.RequestGetPayload<{
  include: {
    type: true; department: true; requester: true;
    lineItems: true;
    approvals: { include: { actedBy: true } };
    attachments: true;
    settleAccount: true;
    forDepartment: true;
    splits: { include: { account: true } };
  };
}>;

type Org = { name: string; address: string | null; phone: string | null; email: string | null; logoKey: string | null };

/** General one-page summary used for non-expense requests (income, proposals, bookings) */
export function SummarySheet({ r, org, user }: { r: PrintRequest; org: Org; user: { name: string } }) {
  const signed = r.approvals.filter((a) => a.status === "APPROVED");
  const income = r.type.category === "INCOME";
  return (
      <article className="relative mx-auto max-w-[820px] overflow-hidden bg-white shadow-xl print:max-w-none print:shadow-none">
      {r.status !== "APPROVED" && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="rotate-[-24deg] text-7xl font-black uppercase tracking-widest text-slate-200/70 sm:text-8xl">
            {r.status === "PENDING" ? "Pending" : r.status === "DRAFT" ? "Draft" : DECISION[r.status] ?? r.status}
          </span>
        </div>
      )}
      <header className="flex items-center gap-4 border-b-4 border-brand-600 px-6 py-6 sm:px-10">
        {org.logoKey ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={fileUrl(org.logoKey)!} alt="" className="h-16 w-16 object-contain" />
        ) : (
          <span className="brand-gradient grid h-14 w-14 shrink-0 place-items-center rounded-2xl text-white"><Church size={28} /></span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-extrabold leading-tight sm:text-2xl">{org.name}</h1>
          <p className="text-xs text-muted">{[org.address, org.phone, org.email].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted">{r.type.name}</p>
          <p className="font-mono text-lg font-bold">{r.refNo}</p>
        </div>
      </header>

      <div className="relative space-y-6 px-6 py-6 sm:px-10">
        <section className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          <Field label="Title" value={r.title} wide />
          <Field label="Department" value={deptLabel(r)} />
          <Field label="Raised by" value={r.requester.name} />
          {income ? <Field label="Brought in by" value={r.payee ?? r.requester.name} /> : <Field label="Pay to" value={r.payee ?? r.requester.name} />}
          <Field label="Date submitted" value={date(r.submittedAt)} />
          <Field label={income ? "Date received" : "Needed by"} value={date(r.neededBy)} />
          {r.type.hasAmount && <Field label="Amount" value={money(r.amount, r.currency)} strong />}
            {r.settledAt && (
              <>
                <Field label={income ? "Amount received" : "Amount paid"} value={money(r.settleAmount ?? r.amount, r.currency)} strong />
                <Field label={income ? "Received via" : "Paid by"} value={[r.settleMethod, r.settleRef].filter(Boolean).join(" · ")} />
                {accountsLabel(r) && <Field label={income ? "Paid into" : "Paid from"} value={accountsLabel(r)!} />}
                <Field label={income ? "Date received" : "Date paid"} value={date(r.settleDate)} />
                {r.ackAt && <Field label="Money received by" value={`${r.ackName} · ${date(r.ackAt)}`} />}
              </>
            )}
        </section>
        {r.description && (
          <section>
            <p className="label">Purpose</p>
            <p className="whitespace-pre-wrap text-sm">{r.description}</p>
          </section>
        )}

        {r.lineItems.length > 0 && (
          <table className="w-full border border-line text-sm">
            <thead className="bg-brand-50">
              <tr><th className="th">#</th><th className="th">Description</th><th className="th text-right">Qty</th><th className="th text-right">Unit price</th><th className="th text-right">Amount</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {r.lineItems.map((li, i) => (
                <tr key={li.id}>
                  <td className="px-4 py-2 text-muted">{i + 1}</td>
                  <td className="px-4 py-2">{li.description}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{li.quantity}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{money(li.unitPrice, r.currency)}</td>
                  <td className="px-4 py-2 text-right font-semibold tabular-nums">{money(li.quantity * li.unitPrice, r.currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-brand-50 font-bold"><td colSpan={4} className="px-4 py-2 text-right">Total</td><td className="px-4 py-2 text-right tabular-nums">{money(r.amount, r.currency)}</td></tr>
            </tfoot>
          </table>
        )}

        <section>
          <p className="label">Approval record</p>
          <table className="w-full border border-line text-sm">
            <thead className="bg-brand-50"><tr><th className="th">Step</th><th className="th">Officer</th><th className="th">Decision</th><th className="th">Date</th><th className="th">Remarks</th></tr></thead>
            <tbody className="divide-y divide-line">
              {r.approvals.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2 font-medium">{a.name}</td>
                  <td className="px-4 py-2">{a.actedBy?.name ?? "—"}</td>
                  <td className="px-4 py-2">{a.status === "APPROVED" ? a.actionLabel : DECISION[a.status]}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{date(a.actedAt, true)}</td>
                  <td className="px-4 py-2 text-muted">{a.comment ?? a.note ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="grid grid-cols-2 gap-6 pt-4 sm:grid-cols-3">
          <Sig url={fileUrl(r.requesterSignatureKey)} name={r.requester.name} role={income ? "Recorded by" : "Requested by"} at={r.submittedAt} />
          {signed.map((a) => <Sig key={a.id} url={fileUrl(a.signatureKey)} name={a.actedBy?.name ?? ""} role={a.name} at={a.actedAt} />)}
          {r.ackAt && <Sig url={fileUrl(r.ackSignatureKey)} name={r.ackName ?? ""} role="Money received by" at={r.ackAt} />}
        </section>

        <footer className="flex justify-between border-t border-line pt-3 text-[10px] text-muted">
          <span>{r.attachments.some((a) => a.kind !== "SIGNED") ? `${plural(r.attachments.filter((a) => a.kind !== "SIGNED").length, "supporting document")} attached` : ""}</span>
          <span>Generated {date(new Date(), true)} by {user.name} · StewardFlow</span>
        </footer>
      </div>
    </article>
  );
}

function Field({ label, value, wide, strong }: { label: string; value: string; wide?: boolean; strong?: boolean }) {
  return (
    <div className={wide ? "col-span-2 sm:col-span-3" : ""}>
      <p className="text-[10px] font-bold uppercase tracking-wider text-muted">{label}</p>
      <p className={strong ? "text-lg font-extrabold" : "font-semibold"}>{value}</p>
    </div>
  );
}

function Sig({ url, name, role, at }: { url: string | null; name: string; role: string; at: Date | null }) {
  return (
    <div className="text-center">
      <div className="grid h-16 place-items-end justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url && <img src={url} alt="" className="max-h-16 object-contain" />}
      </div>
      <div className="mt-1 border-t border-ink/60 pt-1">
        <p className="text-sm font-bold">{name}</p>
        <p className="text-[11px] text-muted">{role}</p>
        <p className="text-[10px] text-muted">{date(at)}</p>
      </div>
    </div>
  );
}
