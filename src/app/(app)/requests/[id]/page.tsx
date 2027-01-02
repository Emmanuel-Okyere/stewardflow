import Link from "next/link";
import { notFound } from "next/navigation";
import { Printer, Pencil, Send, Ban, Paperclip, FileText, Trash2, MessageSquare, RefreshCw, Lock, CheckCircle2, HandCoins } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canViewRequest } from "@/lib/access";
import { canAcknowledge, recordView } from "@/lib/workflow";
import { fileUrl, maxRequestBytes, maxUploadBytes } from "@/lib/storage";
import { awaitingAck, certificateReady, requestDocs } from "@/lib/documents";
import { pastReceivers } from "@/lib/outside";
import { smsEnabled } from "@/lib/notify";
import { displayPhone } from "@/lib/phone";
import { AcknowledgePanel } from "@/components/AcknowledgePanel";
import { ReceiptsCard } from "@/components/ReceiptsCard";
import { ago, date, money } from "@/lib/format";
import { Avatar, PageHeader, StatusBadge, TypeIcon } from "@/components/ui";
import { FlowTracker } from "@/components/FlowTracker";
import { ApprovalPanel } from "@/components/ApprovalPanel";
import { FormsCard } from "@/components/FormsCard";
import { BudgetCheck, type BudgetPosition } from "@/components/BudgetCheck";
import { auxiliaryBalances, churchShare, deptBudgets, ownMoneyAccounts } from "@/lib/budget";
import { requireOrg } from "@/lib/org";
import { SubmitButton } from "@/components/SubmitButton";
import { addComment, cancelRequest, deleteAttachment, refreshApprovers, rerouteAction, submitDraft } from "../actions";

export const metadata = { title: "Request" };

const VERB: Record<string, string> = {
  CREATED: "created the request", SUBMITTED: "submitted for approval", VIEWED: "viewed the request", APPROVED: "approved",
  REJECTED: "declined", RETURNED: "returned for changes", SKIPPED: "step skipped", COMMENT: "commented", CANCELLED: "cancelled the request",
  COMPLETED: "request fully approved", EDITED: "updated the request", PAYMENT_EDITED: "changed the payment details",
  ACKNOWLEDGED: "confirmed receiving the money", ACKNOWLEDGED_OUTSIDE: "recorded who received the money", RECEIPTS: "added receipts", RECEIPT_REMOVED: "removed a receipt",
};

export default async function RequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; receipts?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { done, receipts: receiptUpload } = await searchParams;
  if (!(await canViewRequest(user, id))) notFound();

  // Viewing is recorded before anything else – approvers must have viewed before they can act
  await recordView(id, user.id);

  const r = await db.request.findUniqueOrThrow({
    where: { id },
    include: {
      type: { include: { steps: { orderBy: { order: "asc" } } } },
      department: true,
      requester: true,
      lineItems: { orderBy: { sortOrder: "asc" } },
      attachments: { orderBy: { createdAt: "asc" }, include: { uploadedBy: { select: { name: true } } } },
      approvals: { orderBy: { order: "asc" }, include: { actedBy: true, candidates: { include: { user: true } } } },
      activities: { where: { action: { not: "ESCALATED" } }, orderBy: { createdAt: "asc" }, include: { user: true } },
      views: { include: { user: true }, orderBy: { firstViewedAt: "asc" } },
      settleAccount: true,
      splits: { include: { account: { select: { name: true } } }, orderBy: { amount: "desc" } },
      forDepartment: { select: { id: true, name: true } },
    },
  });

  const pending = r.approvals.find((a) => a.status === "PENDING");
  const iAmApprover = r.status === "PENDING" && pending?.candidates.some((c) => c.userId === user.id);
  const myView = r.views.find((v) => v.userId === user.id);
  const mine = r.requesterId === user.id;
  const editable = mine && ["DRAFT", "RETURNED"].includes(r.status);
  const signed = r.approvals.filter((a) => a.status === "APPROVED");
  const org = await requireOrg();
  const settledBy = r.settledById ? (await db.user.findUnique({ where: { id: r.settledById }, select: { name: true } }))?.name : null;
  const isTreasury = user.isAdmin || user.roleKeys.some((k) => ["TREASURER", "ASST_TREASURER"].includes(k));
  // active accounts, plus those already on a payment being corrected
  const loadAccounts = (keepIds: (string | null)[]) =>
    db.paymentAccount.findMany({
      where: { OR: [{ isActive: true }, { id: { in: keepIds.filter((x): x is string => !!x) } }] },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, details: true },
    });
  // members for "Received by" / "Handed in by": treasury team first
  const loadPeople = async () =>
    (await db.user.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        name: true,
        roles: { select: { role: { select: { key: true } } } },
        memberships: { where: { isActive: true }, select: { department: { select: { code: true, name: true } } } },
      },
    })).map((u) => ({
      name: u.name,
      treasury:
        u.roles.some((x) => ["TREASURER", "ASST_TREASURER"].includes(x.role.key)) ||
        u.memberships.some((m) => m.department.code === "TRS" || /treasur/i.test(m.department.name)),
    }));
  // the department's budget with this request in it
  const budgetDept = r.type.category === "EXPENSE" && !r.districtFor && !r.conferenceFor && !["REJECTED", "CANCELLED"].includes(r.status) ? r.forDepartment ?? r.department : null;
  const budgetYear = (r.settleDate ?? r.completedAt ?? r.submittedAt ?? new Date()).getUTCFullYear();
  let budget: { position: BudgetPosition; amount: number } | null = null;
  if (budgetDept) {
    const [all, aux, own] = await Promise.all([deptBudgets(budgetYear, { departmentIds: [budgetDept.id], without: r.id }), auxiliaryBalances(budgetYear), ownMoneyAccounts()]);
    budget = { position: { ...all.get(budgetDept.id)!, auxiliary: aux.get(budgetDept.id)?.balance ?? null }, amount: churchShare(r, own) };
  }
  const showForms = r.type.category === "EXPENSE" || !!r.settleMethod;
  // Was this request started on an older version of its approval route?
  const currentRoute = r.type.steps.filter((s) => s.minAmount == null || r.amount >= s.minAmount).map((s) => s.name).join("|");
  const outdatedRoute = r.status === "PENDING" && currentRoute !== r.approvals.map((a) => a.name).join("|");

  // confirmation after the current user approved / returned / declined
  const nextStep = r.approvals.find((a) => a.status === "PENDING");
  const thresholds = { voucherLimit: org.voucherLimit, sdaThreshold: org.sdaThreshold };
  const expense = r.type.category === "EXPENSE";
  const waitingAck = awaitingAck(r);
  const iReceive = waitingAck && (await canAcknowledge(r.id, user.id));
  const linkText = iReceive && r.signVia === "LINK" ? await db.emailLog.findFirst({ where: { requestId: r.id, kind: "sign" }, orderBy: { createdAt: "desc" }, select: { status: true } }) : null;
  const ackDepartments = [r.department.name, r.forDepartment?.name].filter((n, i, all) => n && all.indexOf(n) === i).join(" or ");
  const limits = { maxFileMb: maxUploadBytes() / 1024 / 1024, maxTotalMb: maxRequestBytes() / 1024 / 1024 };
  const askReceipts = { limits };
  const myDepartments = [...user.departmentIds, ...user.elderDepartmentIds];
  const canAddReceipts = isTreasury || mine || myDepartments.includes(r.departmentId) || (!!r.forDepartmentId && myDepartments.includes(r.forDepartmentId));
  const documents = r.attachments.filter((a) => !["RECEIPT", "SIGNED"].includes(a.kind));
  const signedCopies = r.attachments.filter((a) => a.kind === "SIGNED");
  const receipts = r.attachments.filter((a) => a.kind === "RECEIPT");
  // after the approvals an expense is paid, then the department confirms who received the money
  const closing = expense && !["REJECTED", "CANCELLED"].includes(r.status) && !(r.settledAt && !r.ackDueAt && r.status === "APPROVED")
    ? [
        ...(r.approvals.some((a) => a.capturesSettlement) ? [] : [{
          id: "pay", name: "Payment", actionLabel: "", candidates: ["the treasury"], actedBy: settledBy, actedAt: r.settledAt,
          status: r.settledAt ? "APPROVED" : r.status === "APPROVED" ? "PENDING" : "WAITING",
        }]),
        { id: "ack", name: "Money received", actionLabel: "", candidates: [(waitingAck && r.signVia && r.signName) || ackDepartments], actedBy: r.ackName, actedAt: r.ackAt, status: r.ackAt ? "APPROVED" : waitingAck ? "PENDING" : "WAITING" },
      ]
    : [];

  const doneForm =
    done === "submitted" && expense && requestDocs(r, thresholds).includes("REQ") ? { href: `/print/${r.id}?doc=REQ`, label: "Open requisition form" }
    : done === "received" ? (certificateReady(r) ? { href: `/print/${r.id}?doc=HONOUR`, label: "Open honour certificate" } : r.docKind?.includes("SDA") ? { href: `/print/${r.id}?doc=SDA`, label: "Open pay voucher" } : r.docKind?.includes("VOUCHER") ? { href: `/print/${r.id}?doc=VOUCHER`, label: "Open pay voucher" } : null)
    : null;
  const doneText =
    done === "submitted" && r.status === "PENDING" ? `Submitted.${nextStep ? ` It's now waiting on ${nextStep.candidates.map((c) => c.user.name).join(", ") || nextStep.name}.` : ""}`
      : done === "received" && r.ackAt ? `${money(r.settleAmount ?? r.amount, r.currency)} confirmed as received by ${r.ackName}.`
      : done === "approve"
      ? r.status === "APPROVED"
        ? waitingAck ? `Payment recorded. ${ackDepartments} will confirm who received the money.` : r.type.category === "INCOME" ? "Approved. This record is complete." : "Approved. The request is now fully approved."
        : nextStep
          ? `Approved. It's now waiting on ${nextStep.candidates.map((c) => c.user.name).join(", ") || "the next approver"} for ${nextStep.name}.`
          : "Approved."
      : done === "return" ? `Returned to ${r.requester.name} to make changes.`
      : done === "reject" ? `Declined. ${r.requester.name} has been told.`
      : null;

  return (
    <>
      {doneText && (
        <div role="status" className="mb-4 flex items-start gap-3 rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-900 ring-1 ring-emerald-200">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" />
          <span className="flex-1">
            {doneText}
            {doneForm && <> <Link href={doneForm.href} target="_blank" className="whitespace-nowrap font-bold underline">{doneForm.label}</Link></>}
          </span>
          <Link href={`/requests/${r.id}`} className="text-xs font-semibold text-emerald-700 hover:underline" aria-label="Dismiss">Dismiss</Link>
        </div>
      )}
      {receiptUpload === "failed" && (
        <div role="alert" className="mb-4 rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">
          The payment is saved, but the receipts didn't upload. <a href="#receipts" className="underline">Add them again</a>
        </div>
      )}
      <PageHeader
        back={{ href: "/requests", label: "Requests" }}
        title={r.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-semibold text-ink">{r.refNo}</span>
            <span>·</span>
            <span>{r.type.name}</span>
            <StatusBadge status={r.status} />
          </span>
        }
        actions={
          <>
            <Link href={`/print/${r.id}`} target="_blank" className="btn-secondary"><Printer size={16} /> Print</Link>
            {editable && <Link href={`/requests/${r.id}/edit`} className="btn-secondary"><Pencil size={16} /> Edit</Link>}
            {mine && r.status === "DRAFT" && (
              <form action={submitDraft}>
                <input type="hidden" name="requestId" value={r.id} />
                <SubmitButton confirm="Submit this request for approval?"><Send size={16} /> Submit</SubmitButton>
              </form>
            )}
            {(mine || user.isAdmin) && ["DRAFT", "PENDING", "RETURNED"].includes(r.status) && (
              <form action={cancelRequest}>
                <input type="hidden" name="requestId" value={r.id} />
                <SubmitButton className="btn-ghost !text-rose-600" confirm="Cancel this request?"><Ban size={16} /> Cancel</SubmitButton>
              </form>
            )}
          </>
        }
      />

      {iAmApprover && pending && (
        <a href="#your-action" className="brand-gradient mb-6 flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-semibold text-white xl:hidden">
          <span>Waiting for your review · {pending.name}</span>
          <span className="shrink-0 rounded-full bg-white/20 px-3 py-1 text-xs">Go to action</span>
        </a>
      )}

      {iReceive && (
        <a href="#receive" className="mb-6 flex items-center justify-between gap-3 rounded-2xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white xl:hidden">
          <span className="flex items-center gap-2"><HandCoins size={17} /> Did you receive this money?</span>
          <span className="shrink-0 rounded-full bg-white/20 px-3 py-1 text-xs">Confirm</span>
        </a>
      )}

      {r.status === "RETURNED" && mine && (
        <div className="mb-6 rounded-2xl bg-sky-50 p-4 text-sm text-sky-900 ring-1 ring-sky-200">
          <b>Returned for changes.</b> {r.approvals.find((a) => a.status === "RETURNED")?.comment} —{" "}
          <Link href={`/requests/${r.id}/edit`} className="font-bold underline">edit and resubmit</Link>
        </div>
      )}

      {r.status !== "DRAFT" && (
        <section className="card mb-6 p-5 sm:p-6">
          <FlowTracker
            requester={r.requester.name}
            submittedAt={r.submittedAt}
            steps={[...r.approvals.map((a) => ({
              id: a.id,
              name: a.name,
              status: a.status,
              actionLabel: a.actionLabel,
              actedBy: a.actedBy?.name,
              actedAt: a.actedAt,
              note: a.note?.includes("escalated to administrators") ? null : a.note,
              candidates: a.candidates.map((c) => c.user.name),
            })), ...closing]}
          />
          {user.isAdmin && outdatedRoute && (
            <form action={rerouteAction} className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              <input type="hidden" name="requestId" value={r.id} />
              <span>This request started on an older approval route.</span>
              <SubmitButton className="btn-secondary !py-1.5 text-xs" confirm="Move this request to the current approval route? Approvals already given are kept.">
                <RefreshCw size={14} /> Use current route
              </SubmitButton>
            </form>
          )}
          {user.isAdmin && pending && !outdatedRoute && (
            <form action={refreshApprovers} className="mt-4 border-t border-line pt-3 text-right">
              <input type="hidden" name="requestId" value={r.id} />
              <SubmitButton className="btn-ghost !py-1.5 text-xs"><RefreshCw size={14} /> Re-route current step</SubmitButton>
            </form>
          )}
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <section className="card p-5 sm:p-6">
            <div className="flex items-start gap-4">
              <TypeIcon name={r.type.icon} color={r.type.color} size="lg" />
              <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                {r.type.hasAmount && (
                  <div className="col-span-full">
                    <dt className="label">Amount</dt>
                    <dd className="text-2xl font-extrabold tabular-nums">{money(r.amount, r.currency)}</dd>
                  </div>
                )}
                <div><dt className="label">Department</dt><dd className="font-semibold">{r.department.name}</dd></div>
                {r.forDepartment && <div><dt className="label">Spent for</dt><dd className="font-semibold">{r.forDepartment.name}</dd></div>}
                {r.districtFor && <div><dt className="label">District payment for</dt><dd className="font-semibold">{r.districtFor.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</dd></div>}
                {r.conferenceFor && <div><dt className="label">Conference payment for</dt><dd className="font-semibold">{r.conferenceFor.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</dd></div>}
                <div><dt className="label">Raised by</dt><dd className="font-semibold">{r.requester.name}</dd></div>
                {r.type.category === "INCOME" ? <div><dt className="label">Brought in by</dt><dd className="font-semibold">{r.payee ?? r.requester.name}</dd></div> : r.type.hasAmount && <div><dt className="label">Pay to</dt><dd className="font-semibold">{r.payee ?? r.requester.name}</dd></div>}
                <div><dt className="label">{r.type.category === "INCOME" ? "Date received" : "Needed by"}</dt><dd className="font-semibold">{date(r.neededBy)}</dd></div>
                <div><dt className="label">Submitted</dt><dd className="font-semibold">{date(r.submittedAt, true)}</dd></div>
              </dl>
            </div>
            {r.description && (
              <div className="mt-6 whitespace-pre-wrap rounded-xl bg-canvas p-4 text-sm leading-relaxed">{r.description}</div>
            )}
          </section>

          {r.lineItems.length > 0 && (
            <section className="card overflow-hidden">
              <h2 className="border-b border-line px-5 py-3.5 font-bold">Line items</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px]">
                  <thead className="bg-brand-50/40"><tr><th className="th">#</th><th className="th">Description</th><th className="th text-right">Qty</th><th className="th text-right">Unit</th><th className="th text-right">Total</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {r.lineItems.map((li, i) => (
                      <tr key={li.id}>
                        <td className="td text-muted">{i + 1}</td>
                        <td className="td font-medium">{li.description}</td>
                        <td className="td text-right tabular-nums">{li.quantity}</td>
                        <td className="td text-right tabular-nums">{money(li.unitPrice, r.currency)}</td>
                        <td className="td text-right font-bold tabular-nums">{money(li.quantity * li.unitPrice, r.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr className="bg-brand-50/60"><td colSpan={4} className="td text-right font-semibold text-muted">Total</td><td className="td text-right text-base font-extrabold tabular-nums">{money(r.amount, r.currency)}</td></tr></tfoot>
                </table>
              </div>
            </section>
          )}

          <section className="card p-5">
            <h2 className="mb-3 flex items-center gap-2 font-bold"><Paperclip size={17} /> Attachments</h2>
            {documents.length === 0 ? (
              <p className="text-sm text-muted">No documents attached.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {documents.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 rounded-xl border border-line p-3">
                    {a.contentType.startsWith("image/") ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={fileUrl(a.blobKey)!} alt="" className="h-11 w-11 rounded-lg object-cover" />
                    ) : (
                      <span className="grid h-11 w-11 place-items-center rounded-lg bg-brand-50 text-brand-600"><FileText size={20} /></span>
                    )}
                    <a href={fileUrl(a.blobKey)!} target="_blank" className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold hover:underline">{a.fileName}</span>
                      <span className="text-xs text-muted">{(a.size / 1024).toFixed(0)} KB</span>
                    </a>
                    {editable && (
                      <form action={deleteAttachment}>
                        <input type="hidden" name="id" value={a.id} />
                        <button className="rounded-lg p-1.5 text-muted hover:bg-rose-50 hover:text-rose-600" aria-label="Remove"><Trash2 size={15} /></button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {expense && (r.settledAt || receipts.length > 0) && (
            <ReceiptsCard
              requestId={r.id}
              canAdd={!!r.settledAt && canAddReceipts}
              prompt={!!r.needsReceipt}
              limits={limits}
              receipts={receipts.map((a) => ({
                id: a.id, name: a.fileName, url: fileUrl(a.blobKey)!, image: a.contentType.startsWith("image/"),
                by: a.uploadedBy.name, on: date(a.createdAt), canRemove: a.uploadedById === user.id || isTreasury,
              }))}
            />
          )}

          {(r.requesterSignatureKey || signed.length > 0 || r.ackAt) && (
            <section className="card p-5">
              <h2 className="mb-4 font-bold">Signatures</h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                {r.requesterSignatureKey && <SigBox url={fileUrl(r.requesterSignatureKey)} name={r.requester.name} role="Requested by" at={r.submittedAt} />}
                {signed.map((a) => <SigBox key={a.id} url={fileUrl(a.signatureKey)} name={a.actedBy?.name ?? ""} role={a.name} at={a.actedAt} />)}
                {r.ackAt && <SigBox url={fileUrl(r.ackSignatureKey)} name={r.ackName ?? ""} role="Money received by" at={r.ackAt} />}
                {r.ackVia && r.ackVia !== "LINK" && <SigBox url={fileUrl(r.ackWitnessSignatureKey)} name={r.ackWitness ?? ""} role="Witnessed by" at={r.ackAt} />}
              </div>
              {signedCopies.map((a) => (
                <a key={a.id} href={fileUrl(a.blobKey)!} target="_blank" className="mt-3 block text-sm font-semibold text-brand-700 hover:underline">Signed form: {a.fileName}</a>
              ))}
            </section>
          )}
        </div>

        <aside className="space-y-6">
          {iReceive && (
            <AcknowledgePanel
              outside={{
                title: r.title,
                church: org.name,
                people: (await pastReceivers([r.departmentId, ...(r.forDepartmentId ? [r.forDepartmentId] : [])])),
                canText: org.smsOn && (smsEnabled() || process.env.NODE_ENV !== "production"),
                limits,
                waiting: r.signVia ? {
                  via: r.signVia === "LINK" ? "LINK" : "PAPER", name: r.signName ?? "", phone: displayPhone(r.signPhone),
                  until: r.signExpires ? date(r.signExpires) : null, expired: !!r.signExpires && r.signExpires < new Date(), failed: linkText?.status === "FAILED",
                } : null,
              }}
              requestId={r.id}
              amount={money(r.settleAmount ?? r.amount, r.currency)}
              paidBy={settledBy ?? null}
              how={[r.settleMethod, r.settleRef, date(r.settleDate)].filter(Boolean).join(" · ")}
              name={user.name}
              signatureUrl={fileUrl(user.signatureKey)}
            />
          )}
          {waitingAck && !iReceive && (
            <div className="card flex gap-3 p-4 text-sm">
              <HandCoins size={18} className="mt-0.5 shrink-0 text-amber-500" />
              <p className="text-muted">Paid. Waiting for <b className="text-ink">{ackDepartments}</b> to confirm who received the money.</p>
            </div>
          )}
          {budget && budgetDept && <BudgetCheck department={budgetDept.name} year={budgetYear} position={budget.position} amount={budget.amount} currency={r.currency} counted={r.status === "APPROVED"} />}
          {iAmApprover && pending && myView && (
            <ApprovalPanel
              requestId={r.id}
              stepName={pending.name}
              actionLabel={pending.actionLabel}
              viewedAt={date(myView.lastViewedAt, true)}
              signatureUrl={fileUrl(user.signatureKey)}
              settlement={
                pending.capturesSettlement
                  ? { category: r.type.category, declared: r.amount, currency: r.currency, payee: r.payee ?? r.requester.name, people: await loadPeople(), accounts: await loadAccounts([]), receipts: expense ? askReceipts : undefined }
                  : null
              }
            />
          )}
          {!iAmApprover && pending && (
            <div className="card flex gap-3 p-4 text-sm">
              <Lock size={18} className="mt-0.5 shrink-0 text-amber-500" />
              <p className="text-muted">
                Waiting on <b className="text-ink">{pending.candidates.map((c) => c.user.name).join(", ")}</b> for <b className="text-ink">{pending.name}</b>.
              </p>
            </div>
          )}

          {showForms && r.status !== "DRAFT" && (
            <FormsCard
              r={r}
              thresholds={thresholds}
              receipts={askReceipts}
              canRecordPayment={isTreasury && r.status === "APPROVED" && r.type.category === "EXPENSE"}
              settledBy={settledBy}
              payeeName={r.payee ?? r.requester.name}
              people={isTreasury && (r.settledAt || (r.status === "APPROVED" && r.type.category === "EXPENSE")) ? await loadPeople() : []}
              accounts={isTreasury && (r.settledAt || (r.status === "APPROVED" && r.type.category === "EXPENSE")) ? await loadAccounts([r.settleAccountId, ...r.splits.map((x) => x.accountId)]) : []}
              canEditPayment={isTreasury && !!r.settledAt}
            />
          )}

          <section className="card p-5">
            <h2 className="mb-4 flex items-center gap-2 font-bold"><MessageSquare size={17} /> Timeline</h2>
            <ol className="relative space-y-4 border-l-2 border-line pl-5">
              {r.activities.map((a) => (
                <li key={a.id} className="relative">
                  <span className={`absolute -left-[27px] top-1 h-3 w-3 rounded-full ring-4 ring-white ${
                    a.action === "APPROVED" || a.action === "COMPLETED" || a.action === "ACKNOWLEDGED" ? "bg-emerald-500" : a.action === "REJECTED" ? "bg-rose-500" : a.action === "RETURNED" ? "bg-sky-500" : a.action === "VIEWED" ? "bg-slate-300" : a.action === "PAYMENT_EDITED" ? "bg-amber-500" : "bg-brand-500"
                  }`} />
                  <p className="text-sm">
                    <b>{a.user?.name ?? "System"}</b> <span className="text-muted">{VERB[a.action] ?? a.action}</span>
                  </p>
                  {a.note && a.action === "PAYMENT_EDITED" ? (
                    <PaymentChange note={a.note} />
                  ) : a.note && <p className={`mt-1 text-sm ${a.action === "COMMENT" ? "rounded-xl bg-canvas p-2.5" : "text-muted"}`}>{a.note}</p>}
                  <p className="text-[11px] text-muted/80" title={date(a.createdAt, true)}>{ago(a.createdAt)}</p>
                </li>
              ))}
            </ol>
            <form action={addComment} className="mt-5 flex gap-2">
              <input type="hidden" name="requestId" value={r.id} />
              <input name="note" className="input" placeholder="Add a comment…" required />
              <SubmitButton className="btn-secondary">Post</SubmitButton>
            </form>
          </section>

          <section className="card p-5">
            <h2 className="mb-3 font-bold">Viewed by</h2>
            <div className="flex flex-wrap gap-2">
              {r.views.map((v) => (
                <span key={v.userId} className="flex items-center gap-2 rounded-full bg-canvas py-1 pl-1 pr-3 text-xs" title={`First viewed ${date(v.firstViewedAt, true)}`}>
                  <Avatar name={v.user.name} size={22} /> {v.user.name}
                </span>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

function SigBox({ url, name, role, at }: { url: string | null; name: string; role: string; at: Date | null }) {
  return (
    <div className="rounded-xl border border-line p-3 text-center">
      <div className="grid h-16 place-items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt={`Signature of ${name}`} className="max-h-16 object-contain" /> : <span className="text-xs text-muted">—</span>}
      </div>
      <div className="mt-1 border-t border-line pt-1.5">
        <p className="truncate text-sm font-bold">{name}</p>
        <p className="truncate text-[11px] text-muted">{role}</p>
        <p className="text-[10px] text-muted/80">{date(at)}</p>
      </div>
    </div>
  );
}

/** "Method: Cheque → Bank Transfer; Account: Main → Welfare. Reason: …" shown as a small before/after table */
function PaymentChange({ note }: { note: string }) {
  const [changes, reason] = note.split(". Reason: ");
  return (
    <div className="mt-1 rounded-xl bg-amber-50/70 p-2.5 text-sm ring-1 ring-amber-200/70">
      <table className="w-full text-xs">
        <tbody>
          {(changes ?? "").split("; ").map((c) => {
            const [label, rest = ""] = c.split(": ");
            const [was, now] = rest.split(" → ");
            return (
              <tr key={c} className="align-top">
                <td className="py-0.5 pr-2 font-semibold text-muted">{label}</td>
                <td className="py-0.5 pr-2 text-muted line-through decoration-rose-400">{was}</td>
                <td className="py-0.5 font-semibold text-ink">{now}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {reason && <p className="mt-1.5 text-xs"><span className="font-semibold">Reason:</span> {reason}</p>}
    </div>
  );
}
