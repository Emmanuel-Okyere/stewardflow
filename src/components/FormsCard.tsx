import Link from "next/link";
import { FileText, Printer, Banknote, HandCoins, Lock } from "lucide-react";
import { certificateReady, DOC_INFO, docNumber, requestDocs, type DocKind } from "@/lib/documents";
import { date, money } from "@/lib/format";
import { RecordPaymentForm } from "./RecordPaymentForm";
import { EditPaymentForm } from "./EditPaymentForm";
import type { Account, Person } from "./SettlementFields";
import type { UploadLimits } from "./ReceiptPicker";

type R = {
  id: string; status: string; amount: number; currency: string; payee: string | null;
  needsReceipt: boolean | null; docKind: string | null; docNo: string | null; certNo: string | null; refNo: string;
  settleMethod: string | null; settleRef: string | null; settleAmount: number | null; settleDate: Date | null; settleParty: string | null;
  settleAccount?: { name: string } | null;
  splits?: { accountId: string; amount: number; account: { name: string } }[];
  settleAccountId?: string | null;
  settledAt: Date | null; ackDueAt: Date | null; ackAt: Date | null; ackName: string | null;
  type: { category: string };
};

/** Which paper forms apply to this request and the treasury's payment/receipt record */
export function FormsCard({
  r, thresholds, canRecordPayment, settledBy, payeeName, people = [], accounts = [], canEditPayment = false, receipts,
}: { r: R; thresholds: { voucherLimit: number; sdaThreshold: number }; canRecordPayment: boolean; settledBy?: string | null; payeeName?: string; people?: Person[]; accounts?: Account[]; canEditPayment?: boolean; receipts: { limits: UploadLimits } }) {
  const docs: DocKind[] = requestDocs(r, thresholds);
  const income = r.type.category === "INCOME";
  const fmt = (n: number) => money(n, r.currency);
  return (
    <section className="card p-5">
      {docs.length > 0 && (
        <>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-bold"><FileText size={17} /> Forms</h2>
            <Link href={`/print/${r.id}`} target="_blank" className="text-sm font-semibold text-brand-600 hover:underline">Print all</Link>
          </div>
          <ul className="space-y-2">
            {docs.map((d) => d === "HONOUR" && !certificateReady(r) ? (
              <li key={d} className="flex items-center gap-3 rounded-xl border border-dashed border-line p-3">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-canvas text-muted"><Lock size={15} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-muted">{DOC_INFO[d].title}</span>
                  <span className="block text-xs text-muted">Ready when the money is confirmed received</span>
                </span>
              </li>
            ) : (
              <li key={d}>
                <Link href={`/print/${r.id}?doc=${d}`} target="_blank" className="flex items-center gap-3 rounded-xl border border-line p-3 hover:bg-brand-50/50">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600"><Printer size={16} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{DOC_INFO[d].title}</span>
                    <span className="block font-mono text-xs text-muted">
                      {docNumber(d, r) ?? (r.status === "APPROVED" ? "—" : "Number issued on approval")}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
            {!income && !r.settledAt && !docs.some((d) => d !== "REQ") && (
              <li className="flex items-center gap-3 rounded-xl border border-dashed border-line p-3">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-canvas text-muted"><Lock size={15} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-muted">Pay voucher or honour certificate</span>
                  <span className="block text-xs text-muted">Ready once the payment is recorded</span>
                </span>
              </li>
            )}
          </ul>
        </>
      )}

      {r.settleMethod ? (
        <div className={docs.length ? "mt-5 border-t border-line pt-4" : ""}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold">
            {income ? <HandCoins size={16} /> : <Banknote size={16} />} {income ? "Receipt" : "Payment"}
          </h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <div><dt className="text-xs text-muted">{income ? "Received" : "Paid"}</dt><dd className="font-bold">{fmt(r.settleAmount ?? r.amount)}</dd></div>
            <div><dt className="text-xs text-muted">Method</dt><dd className="font-semibold">{r.settleMethod}</dd></div>
            {(r.splits?.length ?? 0) > 1 ? (
              <div className="col-span-2">
                <dt className="text-xs text-muted">{income ? "Paid into" : "Paid from"} · {r.splits!.length} accounts</dt>
                <dd className="mt-1 space-y-1">
                  {r.splits!.map((x) => (
                    <div key={x.accountId} className="flex items-center gap-2">
                      <span className="flex-1 font-semibold">{x.account.name}</span>
                      <span className="tabular-nums">{fmt(x.amount)}</span>
                      <span className="w-10 text-right text-xs text-muted">{Math.round((x.amount / (r.settleAmount ?? r.amount)) * 100)}%</span>
                    </div>
                  ))}
                </dd>
              </div>
            ) : r.settleAccount && <div><dt className="text-xs text-muted">{income ? "Paid into" : "Paid from"}</dt><dd className="font-semibold">{r.settleAccount.name}</dd></div>}
            {r.settleRef && <div><dt className="text-xs text-muted">{r.settleMethod === "Cheque" ? "Cheque no." : "Reference"}</dt><dd className="font-semibold">{r.settleRef}</dd></div>}
            <div><dt className="text-xs text-muted">Date</dt><dd className="font-semibold">{date(r.settleDate)}</dd></div>
            {r.ackAt ? (
              <div className="col-span-2"><dt className="text-xs text-muted">Received by</dt><dd className="font-semibold">{r.ackName} · {date(r.ackAt)}</dd></div>
            ) : r.settleParty && <div><dt className="text-xs text-muted">{income ? "Handed in by" : "Received by"}</dt><dd className="font-semibold">{r.settleParty}</dd></div>}
            {settledBy && <div><dt className="text-xs text-muted">Recorded by</dt><dd className="font-semibold">{settledBy}</dd></div>}
          </dl>
          {income && r.settleAmount != null && Math.abs(r.settleAmount - r.amount) >= 0.01 && (
            <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs font-medium text-amber-800">
              Declared {fmt(r.amount)} · received {fmt(r.settleAmount)} ({r.settleAmount > r.amount ? "+" : ""}{fmt(r.settleAmount - r.amount)})
            </p>
          )}
          {canEditPayment && (
            <EditPaymentForm
              requestId={r.id}
              category={r.type.category}
              declared={r.amount}
              currency={r.currency}
              payee={payeeName ?? r.payee}
              people={people}
              accounts={accounts}
              initial={{
                method: r.settleMethod, ref: r.settleRef, amount: r.settleAmount, party: r.settleParty, accountId: r.settleAccountId ?? null,
                splits: r.splits?.map((x) => ({ accountId: x.accountId, amount: x.amount })),
                needsReceipt: r.needsReceipt ?? (r.docKind ? !r.docKind.split(",").includes("HONOUR") : null),
                date: r.settleDate ? r.settleDate.toISOString().slice(0, 10) : null,
              }}
            />
          )}
        </div>
      ) : (
        canRecordPayment && (
          <div className={docs.length ? "mt-4" : ""}>
            <RecordPaymentForm requestId={r.id} amount={r.amount} currency={r.currency} payee={payeeName ?? r.payee} people={people} accounts={accounts} receipts={receipts} />
          </div>
        )
      )}
    </section>
  );
}
