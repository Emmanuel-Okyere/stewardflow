import type { PrintRequest } from "./SummarySheet";
import { fileUrl } from "@/lib/storage";
import { amountInWords, DOC_INFO, slotOf, type DocKind } from "@/lib/documents";
import { accountsLabel, deptLabel } from "@/lib/format";

/**
 * Printable church forms, laid out like the paper originals:
 * Expense Request Form, Payment Voucher, Honour Certificate and the SDA voucher.
 * One form per A4 sheet. Filled-in values print in dark blue, like a pen on the form.
 */

export type FormOrg = { name: string; letterhead: string | null; logoKey: string | null; currency: string };

type Slot = "ELDER" | "PASTOR" | "TREASURER";
type Signer = { name: string; signatureUrl: string | null; at: Date | null };

const ddmmyyyy = (d: Date | null | undefined) =>
  d ? `${String(d.getDate()).padStart(2, "0")} / ${String(d.getMonth() + 1).padStart(2, "0")} / ${d.getFullYear()}` : "";

const cedis = (n: number, currency: string) =>
  `${currency === "GHS" ? "GH₵" : `${currency} `}${n.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Who signs each line on the forms. Older requests fall back to the step name. */
function signers(r: PrintRequest): Partial<Record<Slot, Signer>> {
  const out: Partial<Record<Slot, Signer>> = {};
  for (const a of r.approvals) {
    if (a.status !== "APPROVED" || !a.actedBy) continue;
    const slot = slotOf(a);
    if (slot) out[slot] = { name: a.actedBy.name, signatureUrl: fileUrl(a.signatureKey), at: a.actedAt };
  }
  return out;
}

/** The person in the department who confirmed receiving the money */
const receiver = (r: PrintRequest): Signer | undefined =>
  r.ackAt ? { name: r.ackName ?? "", signatureUrl: fileUrl(r.ackSignatureKey), at: r.ackAt } : undefined;

/** A form printed for someone without an account to sign by hand */
export type ToSign = { name: string; phone: string; witness: string };

/** Who took the money and, when they have no account, the member who witnessed it (or sent the link) */
function ReceiverRows({ r, toSign, label, bold }: { r: PrintRequest; toSign?: ToSign; label: string; bold?: boolean }) {
  if (toSign) {
    return (
      <div className="space-y-5 pb-3 pt-5">
        <SignatureRow label={label} signer={{ name: toSign.name, signatureUrl: null, at: null }} bold={bold} />
        <SignatureRow label="Witnessed by" signer={{ name: toSign.witness, signatureUrl: null, at: null }} bold={bold} />
      </div>
    );
  }
  const signer = receiver(r) ?? (r.settleParty ? { name: r.settleParty, signatureUrl: null, at: null } : undefined);
  return (
    <>
      <SignatureRow label={label} signer={signer} note={r.ackVia === "PAPER" ? "Signed on paper, copy attached" : undefined} bold={bold} />
      {r.ackVia && <SignatureRow label={r.ackVia === "LINK" ? "Link sent by" : "Witnessed by"} signer={{ name: r.ackWitness ?? "", signatureUrl: fileUrl(r.ackWitnessSignatureKey), at: r.ackAt }} note={r.ackVia === "LINK" ? "Signed by private link" : undefined} bold={bold} />}
    </>
  );
}

/* ------------------------------ Building blocks ------------------------------ */

function Sheet({ children, status }: { children: React.ReactNode; status: string }) {
  const stamp = status === "APPROVED" ? null : status === "PENDING" ? "PENDING" : status === "REJECTED" ? "DECLINED" : status;
  return (
    <section className="paper-sheet relative mx-auto mb-8 w-full max-w-[210mm] bg-white px-[7%] py-[6%] text-[13px] leading-snug text-black shadow-xl print:mb-0 print:max-w-none print:shadow-none">
      {stamp && (
        <span className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden">
          <span className="rotate-[-28deg] text-7xl font-black tracking-[.2em] text-slate-200/80 sm:text-8xl">{stamp}</span>
        </span>
      )}
      <div className="relative" style={{ fontFamily: "Calibri, Carlito, 'Segoe UI', Arial, sans-serif" }}>{children}</div>
    </section>
  );
}

function Logo({ org }: { org: FormOrg }) {
  return org.logoKey ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={fileUrl(org.logoKey)!} alt="" className="h-14 max-w-[170px] object-contain" />
  ) : (
    <span className="text-right text-xs font-semibold text-slate-500">{org.name}</span>
  );
}

/** A filled-in value sitting on a dotted line */
function Fill({ children, className = "", min = "" }: { children?: React.ReactNode; className?: string; min?: string }) {
  return (
    <span className={`inline-block border-b border-dotted border-black/70 px-1 align-bottom font-medium text-[#1b2a6b] ${min} ${className}`}>
      {children || " "}
    </span>
  );
}

function Row({ label, children, bold }: { label: string; children?: React.ReactNode; bold?: boolean }) {
  return (
    <div className="flex items-end gap-1.5 py-[7px]">
      <span className={`shrink-0 ${bold ? "font-bold" : ""}`}>{label}</span>
      <Fill className="flex-1">{children}</Fill>
    </div>
  );
}

function Letterhead({ org, department, dateLabel, date }: { org: FormOrg; department: string; dateLabel: string; date: Date | null }) {
  const lines = (org.letterhead || org.name).split(/\r?\n/).filter(Boolean);
  return (
    <div className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 py-3">
      <div className="uppercase">
        {lines.map((l, i) => (
          <p key={i} className={i === lines.length - 1 && lines.length > 1 ? "font-bold" : ""}>{l}</p>
        ))}
      </div>
      <div className="space-y-3 text-right">
        <p>DEPARTMENT: <Fill min="min-w-[180px]" className="text-left">{department}</Fill></p>
        <p>{dateLabel}: <Fill min="min-w-[120px]">{ddmmyyyy(date)}</Fill></p>
      </div>
    </div>
  );
}

function SignatureRow({ label, signer, fallbackName, note, bold = true }: { label: string; signer?: Signer; fallbackName?: string; note?: string; bold?: boolean }) {
  return (
    <div className="grid grid-cols-[1.25fr_1fr] items-end gap-6 py-[6px]">
      <div className="flex items-end gap-1.5">
        <span className={`shrink-0 ${bold ? "font-bold" : ""}`}>{label}</span>
        <Fill className="flex-1">{signer?.name ?? fallbackName}</Fill>
      </div>
      <div className="flex items-end gap-1.5">
        <span className={`shrink-0 ${bold ? "font-bold" : ""}`}>Signature</span>
        <span className="relative inline-block h-6 flex-1 border-b border-dotted border-black/70">
          {!signer?.signatureUrl && note && <span className="absolute bottom-0 left-1 whitespace-nowrap text-[11px] italic text-[#1b2a6b]">{note}</span>}
          {signer?.signatureUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={signer.signatureUrl} alt="" className="absolute bottom-0 left-2 h-11 max-w-[85%] object-contain object-left-bottom" />
          )}
        </span>
      </div>
    </div>
  );
}

function Circle({ on }: { on: boolean }) {
  return (
    <span className="inline-grid h-[14px] w-[24px] place-items-center rounded-[50%] border border-black align-middle">
      {on && <span className="text-[11px] font-bold leading-none text-[#1b2a6b]">✓</span>}
    </span>
  );
}

/* ------------------------------ Forms ------------------------------ */

export function ExpenseRequestForm({ r, org }: { r: PrintRequest; org: FormOrg }) {
  const s = signers(r);
  const items = [...r.lineItems].sort((a, b) => a.sortOrder - b.sortOrder);
  const rows = Math.max(4, items.length);
  const approved = r.status === "APPROVED";
  const declined = r.status === "REJECTED";
  const cheque = r.settleMethod === "Cheque" ? r.settleRef : r.settleRef ? `${r.settleMethod} · ${r.settleRef}` : r.settleMethod;

  return (
    <Sheet status={r.status}>
      <div className="flex items-start justify-between">
        <h2 className="pt-6 text-[15px] tracking-wide">EXPENSE REQUEST FORM</h2>
        <Logo org={org} />
      </div>
      <p className="mt-3 border-b-2 border-black pb-0.5" style={{ fontFamily: "Cambria, Georgia, serif" }}>
        REQ NO: <span className="font-medium text-[#1b2a6b]">{r.refNo}</span>
      </p>
      <Letterhead org={org} department={deptLabel(r)} dateLabel="REQUEST DATE" date={r.submittedAt ?? r.createdAt} />
      <hr className="mb-3 border-black" />

      <p className="font-bold">REQUESTER</p>
      <div className="mb-4 grid grid-cols-2 gap-x-8">
        <Row label="Name:">{[r.requester.title, r.requester.name].filter(Boolean).join(" ")}</Row>
        <Row label="Pay to:">{r.payee ?? r.requester.name}</Row>
      </div>

      <div className="grid grid-cols-[1fr_150px] gap-x-8">
        <p>Description of Expense:</p>
        <p className="text-center">Amount</p>
        {Array.from({ length: rows }).map((_, i) => {
          const it = items[i];
          return (
            <div key={i} className="contents">
              <Fill className="mt-2 w-full">
                {it ? `${it.description}${it.quantity !== 1 ? `  (${it.quantity} × ${cedis(it.unitPrice, r.currency)})` : ""}` : ""}
              </Fill>
              <Fill className="mt-2 w-full text-right">{it ? cedis(it.quantity * it.unitPrice, r.currency) : ""}</Fill>
            </div>
          );
        })}
        {!items.length && r.amount > 0 && <p className="col-span-2 mt-1 text-[#1b2a6b]">{r.title}</p>}
      </div>
      <div className="mt-3 flex items-end justify-between">
        <span>Total Amount</span>
        <span className="flex items-end gap-1">GH₵ <Fill min="min-w-[150px]" className="text-right font-bold">{r.amount.toLocaleString("en-GH", { minimumFractionDigits: 2 })}</Fill></span>
      </div>

      <div className="mt-2 flex items-center gap-24 border border-black px-2 py-5">
        <span>STATUS: <Circle on={r.expenseNature === "PERSONAL"} /> &nbsp;Personal</span>
        <span><Circle on={r.expenseNature !== "PERSONAL"} /> &nbsp;Official</span>
      </div>

      <p className="mt-5 font-bold">Special Instruction:</p>
      <div className="mt-2 min-h-[70px] whitespace-pre-wrap bg-[#f2f2f2] p-3 text-[#1b2a6b]">
        {[r.title, r.description].filter(Boolean).join("\n")}
      </div>

      <div className="mt-6">
        <SignatureRow label="Requested by" signer={{ name: r.requester.name, signatureUrl: fileUrl(r.requesterSignatureKey), at: r.submittedAt }} />
        <p className="py-1 font-bold">APPROVAL STATUS:</p>
        <SignatureRow label="Elder in Charge" signer={s.ELDER} />
        <SignatureRow label="Church Pastor" signer={s.PASTOR} />
      </div>
      {/* Same columns as the signature rows above, so everything lines up */}
      <div className="-mx-1.5 mt-2 grid grid-cols-[1.25fr_1fr] gap-6 bg-[#f2f2f2] px-1.5 py-1.5 font-bold">
        <p className="flex items-center gap-2">Accepted: <Circle on={approved} /></p>
        <p className="flex items-center gap-2">Declined: <Circle on={declined} /></p>
      </div>
      <div className="mt-2 grid grid-cols-[1.25fr_1fr] gap-6 font-bold">
        <p className="flex items-end gap-1.5">Date of Approval <Fill className="flex-1 font-medium">{approved ? ddmmyyyy(r.completedAt) : ""}</Fill></p>
        <p className="flex items-end gap-1.5">Cheque No: <Fill className="flex-1 font-medium">{cheque ?? ""}</Fill></p>
      </div>
    </Sheet>
  );
}

export function HonourCertificate({ r, org, toSign }: { r: PrintRequest; org: FormOrg; toSign?: ToSign }) {
  const s = signers(r);
  // payments made before receipt was confirmed in the app have no acknowledgement
  const name = toSign?.name || r.ackName || r.settleParty || r.payee || r.requester.name;
  // people often type the same words as title, description and item: print them once
  const said = new Set<string>();
  const once = (list: (string | null | undefined)[]) =>
    list.filter((t): t is string => {
      const key = (t ?? "").trim().replace(/\s+/g, " ").toLowerCase();
      return !!key && !said.has(key) && !!said.add(key);
    });
  const [title, description] = once([r.title, r.description]);
  // "Prepaid" + "Prepaid for the 1st week" reads better as the longer one alone
  const purpose = description?.toLowerCase().startsWith(`${title!.trim().toLowerCase()} `) ? description : [title, description].filter(Boolean).join(" – ");
  const items = once(r.lineItems.map((l) => l.description)).join(", ");
  const approved = r.status === "APPROVED";
  const cheque = r.settleMethod === "Cheque" ? r.settleRef : r.settleRef ? `${r.settleMethod} · ${r.settleRef}` : r.settleMethod;
  return (
    <Sheet status={r.status}>
      <div className="flex justify-end"><Logo org={org} /></div>
      <h2 className="mt-2 text-[15px] font-bold tracking-wide">HONOUR CERTIFICATE</h2>
      <p>FOR GOODS &amp; SERVICES PROCURED WITHOUT RECEIPTS</p>
      <p className="mt-6 border-b-2 border-black pb-2" style={{ fontFamily: "Cambria, Georgia, serif" }}>
        CERT NO: <Fill min="min-w-[140px]">{r.certNo ?? ""}</Fill>
      </p>
      <Letterhead org={org} department={deptLabel(r)} dateLabel="DATE" date={toSign ? null : r.ackAt ?? r.completedAt ?? r.submittedAt} />

      <div className="mt-4 font-bold">
        <Row label="NAME" bold>{toSign?.phone ?? r.ackPhone ? `${name}  (${toSign?.phone ?? r.ackPhone})` : name}</Row>
        <Row label="I hereby declare on my honour that I have received the sum of:" bold />
        <div className="flex items-end gap-2 py-[7px]">
          <Fill className="flex-1 font-medium">{amountInWords(r.amount, r.currency)}</Fill>
          <span>(GH₵</span>
          <Fill min="min-w-[120px]" className="text-center">{r.amount.toLocaleString("en-GH", { minimumFractionDigits: 2 })}</Fill>
          <span>) in respect of</span>
        </div>
        <p className="py-[7px]"><Fill className="w-full font-medium">{purpose}</Fill></p>
        <p className="py-[7px]"><Fill className="w-full font-medium">{items}</Fill></p>
      </div>

      <div className="mt-8">
        {(toSign || r.ackAt) && <ReceiverRows r={r} toSign={toSign} label="Received by" />}
        <SignatureRow label="Requested by" signer={{ name: r.requester.name, signatureUrl: fileUrl(r.requesterSignatureKey), at: r.submittedAt }} />
        <p className="font-bold">APPROVAL STATUS:</p>
        <SignatureRow label="Elder in Charge" signer={s.ELDER} />
        <SignatureRow label="Church Pastor" signer={s.PASTOR} />
        <div className="mt-3 grid grid-cols-[1.25fr_1fr] gap-6 font-bold">
          <p className="flex items-end gap-1.5">Date of Approval <Fill className="flex-1 font-medium">{approved ? ddmmyyyy(r.completedAt) : ""}</Fill></p>
          <p className="flex items-end gap-1.5">Cheque No: <Fill className="flex-1 font-medium">{cheque ?? ""}</Fill></p>
        </div>
        <p className="mt-2 border-b border-dotted border-black/70">&nbsp;</p>
      </div>
    </Sheet>
  );
}

/** Payment Voucher (under the voucher limit) and the SDA voucher (at or above the SDA threshold) share this layout */
export function PaymentVoucher({ r, org, kind, toSign }: { r: PrintRequest; org: FormOrg; kind: "VOUCHER" | "SDA"; toSign?: ToSign }) {
  const s = signers(r);
  const method = r.settleMethod
    ? r.settleMethod === "Cheque" && r.settleRef
      ? `Cheque No. ${r.settleRef}`
      : `${r.settleMethod}${r.settleRef ? ` – Ref. ${r.settleRef}` : ""}`
    : kind === "SDA" ? "To be entered by the Treasurer" : "";
  const methodLine = r.settleMethod && accountsLabel(r) ? `${method} (from ${accountsLabel(r)})` : method;
  return (
    <Sheet status={r.status}>
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-[15px] font-bold">PAYMENT VOUCHER</h2>
          <p className="font-bold" style={{ fontFamily: "'Arial Narrow', Impact, sans-serif" }}>
            VOUCHER NO: <Fill min="min-w-[140px]">{r.docNo ?? ""}</Fill>
          </p>
        </div>
        <Logo org={org} />
      </div>
      <hr className="mt-1 border-black" />
      <Letterhead org={org} department={deptLabel(r)} dateLabel="DATE" date={r.settleDate ?? r.completedAt ?? r.submittedAt} />
      <hr className="mb-4 border-black" />

      <Row label="Amount :">{cedis(r.amount, r.currency)}</Row>
      <Row label="The Sum Of:">{amountInWords(r.amount, r.currency)}</Row>
      <Row label="Payment Method:.">{methodLine}</Row>
      <Row label="Amount Paid to:">{toSign?.name ?? r.ackName ?? r.payee ?? r.requester.name}</Row>
      <Row label="On Account Of:">{[r.title, `(${r.refNo})`].join(" ")}</Row>

      <div className="mt-4">
        <p className="font-bold">Approved by:</p>
        <SignatureRow label="Elder in Charge" signer={s.ELDER} bold={false} />
        <p className="font-bold">Authorized by:</p>
        <SignatureRow label="Church Pastor" signer={s.PASTOR} bold={false} />
        <div className="mt-3">
          <ReceiverRows r={r} toSign={toSign} label="Received By:" bold={false} />
          {(toSign || r.ackAt) && (
            <div className="grid grid-cols-[1.25fr_1fr] gap-6">
              <Row label="Phone">{toSign?.phone ?? r.ackPhone}</Row>
              <Row label="Date received">{ddmmyyyy(r.ackAt)}</Row>
            </div>
          )}
        </div>
      </div>
      {s.TREASURER && (
        <p className="mt-6 text-[11px] text-slate-500">
          Payment recorded by {s.TREASURER.name} (Treasurer) on {ddmmyyyy(r.settledAt)}
        </p>
      )}
    </Sheet>
  );
}

export function PaperForm({ kind, r, org, toSign }: { kind: DocKind; r: PrintRequest; org: FormOrg; toSign?: ToSign }) {
  if (kind === "REQ") return <ExpenseRequestForm r={r} org={org} />;
  if (kind === "HONOUR") return <HonourCertificate r={r} org={org} toSign={toSign} />;
  return <PaymentVoucher r={r} org={org} kind={kind} toSign={toSign} />;
}

export { DOC_INFO };
