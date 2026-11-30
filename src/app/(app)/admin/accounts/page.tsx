import { Landmark, ArrowUp, ArrowDown, Power, Trash2 } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { db } from "@/lib/db";
import { money, plural } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { deleteAccount, moveAccount, saveAccount, toggleAccount } from "../actions";

export const metadata = { title: "Payment accounts" };

export default async function Accounts() {
  await requireAdmin();
  const org = await requireOrg();
  const accounts = await db.paymentAccount.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  // how much has gone through each account (approved requests with a recorded payment/receipt)
  const used = await db.request.groupBy({
    by: ["settleAccountId"],
    where: { settleAccountId: { not: null }, status: "APPROVED" },
    _count: true,
    _sum: { settleAmount: true },
  });
  const stats = new Map(used.map((u) => [u.settleAccountId, { count: u._count, total: u._sum.settleAmount ?? 0 }]));

  return (
    <>
      <PageHeader title="Payment accounts" subtitle="The treasury chooses one of these when recording a payment or receipt" />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <section className="card overflow-hidden">
          {accounts.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">No accounts yet. Add one to start recording which account money moves through.</p>
          ) : (
            <ul className="divide-y divide-line">
              {accounts.map((a, i) => {
                const st = stats.get(a.id);
                return (
                  <li key={a.id} className={`px-5 py-4 ${a.isActive ? "" : "bg-canvas/60"}`}>
                    <div className="flex flex-wrap items-start gap-3">
                      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${a.isActive ? "bg-brand-50 text-brand-600" : "bg-slate-100 text-slate-400"}`}><Landmark size={19} /></span>
                      <ActionForm action={saveAccount} className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[1fr_1.3fr_auto]" submit="Save" submitClass="btn-secondary !py-2">
                        <input type="hidden" name="id" value={a.id} />
                        <input name="name" defaultValue={a.name} required className="input !py-2 font-semibold" aria-label="Account name" />
                        <input name="details" defaultValue={a.details ?? ""} className="input !py-2" placeholder="Bank, branch, account number (optional)" aria-label="Details" />
                      </ActionForm>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 pl-[52px] text-xs">
                      <span className="text-muted">
                        {!a.isActive && <b className="mr-1.5 text-slate-500">Switched off ·</b>}
                        {st ? `${plural(st.count, "payment")} · ${money(st.total, org.currency)}` : "Not used yet"}
                      </span>
                      <span className="ml-auto flex gap-1">
                        <form action={moveAccount}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="dir" value="up" />
                          <button disabled={i === 0} className="btn-ghost !px-2 !py-1 disabled:opacity-30" aria-label="Move up"><ArrowUp size={14} /></button></form>
                        <form action={moveAccount}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="dir" value="down" />
                          <button disabled={i === accounts.length - 1} className="btn-ghost !px-2 !py-1 disabled:opacity-30" aria-label="Move down"><ArrowDown size={14} /></button></form>
                        <form action={toggleAccount}><input type="hidden" name="id" value={a.id} />
                          <SubmitButton className="btn-ghost !px-2 !py-1"><Power size={14} /> {a.isActive ? "Switch off" : "Switch on"}</SubmitButton></form>
                        {!st && (
                          <form action={deleteAccount}><input type="hidden" name="id" value={a.id} />
                            <SubmitButton className="btn-ghost !px-2 !py-1 !text-rose-600" confirm={`Delete ${a.name}?`}><Trash2 size={14} /> Delete</SubmitButton></form>
                        )}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="card h-fit p-5">
          <h2 className="mb-1 font-bold">Add an account</h2>
          <p className="mb-4 text-sm text-muted">e.g. Main account, Auxiliary, Welfare, Building fund</p>
          <ActionForm action={saveAccount} submit="Add account">
            <div><label className="label">Name</label><input name="name" required className="input" placeholder="e.g. Building fund" /></div>
            <div><label className="label">Details</label><input name="details" className="input" placeholder="Bank, branch, account number (optional)" /></div>
          </ActionForm>
          <p className="mt-4 text-xs text-muted">
            Accounts already used on a payment can&apos;t be deleted, only switched off, so past records keep their account.
            The first active account is suggested when recording a payment.
          </p>
        </section>
      </div>
    </>
  );
}
