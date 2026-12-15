import { Landmark, ArrowUp, ArrowDown, Power, Trash2, Pencil, Plus } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { db } from "@/lib/db";
import { money, plural } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { deleteAccount, moveAccount, saveAccount, toggleAccount } from "../actions";

export const metadata = { title: "Payment accounts" };

const TINTS = ["#2f6db5", "#b5654a", "#6a5d8a", "#2a9d8f", "#b08a3e", "#8a4f6a"];

export default async function Accounts() {
  await requireAdmin();
  const org = await requireOrg();
  const accounts = await db.paymentAccount.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  // how much has gone through each account: each account's own share of approved payments and receipts
  const used = await db.paymentSplit.groupBy({
    by: ["accountId"],
    where: { request: { status: "APPROVED", settledAt: { not: null } } },
    _count: true,
    _sum: { amount: true },
  });
  const stats = new Map(used.map((u) => [u.accountId, { count: u._count, total: u._sum.amount ?? 0 }]));
  const grand = used.reduce((s, u) => s + (u._sum.amount ?? 0), 0) || 1;

  return (
    <>
      <PageHeader title="Payment accounts" subtitle="The treasury chooses one of these when recording a payment or receipt" />
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_340px]">
        {accounts.length === 0 ? (
          <section className="card px-5 py-10 text-center text-sm text-muted">No accounts yet. Add one to start recording which account money moves through.</section>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {accounts.map((a, i) => {
              const st = stats.get(a.id);
              const tint = a.isActive ? TINTS[i % TINTS.length]! : "#94a3b8";
              const share = st ? Math.round((st.total / grand) * 100) : 0;
              return (
                <li key={a.id} className={`card flex flex-col overflow-hidden ${a.isActive ? "" : "opacity-80"}`} style={{ boxShadow: `inset 0 4px 0 ${tint}` }}>
                  <div className="flex items-start gap-3 p-5 pb-4">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white shadow-sm" style={{ background: tint }}><Landmark size={20} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-bold leading-tight">
                        <span className="truncate">{a.name}</span>
                        {!a.isActive && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">Switched off</span>}
                      </p>
                      <p className={`mt-0.5 truncate text-xs ${a.details ? "text-muted" : "italic text-muted/70"}`}>{a.details || "No bank details added"}</p>
                    </div>
                  </div>
                  <div className="mx-5 mb-4 rounded-xl bg-canvas px-4 py-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Moved through</span>
                      <span className="text-lg font-extrabold tabular-nums">{money(st?.total ?? 0, org.currency)}</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full" style={{ width: `${share}%`, background: tint }} /></div>
                    <p className="mt-1.5 text-xs text-muted">{st ? `${plural(st.count, "payment")} · ${share}% of all money recorded` : "Not used yet"}</p>
                  </div>
                  <details className="group mt-auto border-t border-line">
                    <summary className="flex cursor-pointer list-none items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
                      <Pencil size={13} /> <span className="group-open:hidden">Edit name or bank details</span><span className="hidden group-open:inline">Close</span>
                    </summary>
                    <div className="border-t border-line bg-canvas/40 px-5 py-4">
                      <ActionForm action={saveAccount} className="space-y-3" submit="Save changes" submitClass="btn-primary w-full">
                        <input type="hidden" name="id" value={a.id} />
                        <label className="block"><span className="label">Name</span><input name="name" defaultValue={a.name} required className="input !py-2 font-semibold" /></label>
                        <label className="block"><span className="label">Bank details</span><input name="details" defaultValue={a.details ?? ""} className="input !py-2" placeholder="Bank, branch, account number (optional)" /></label>
                      </ActionForm>
                    </div>
                  </details>
                  <div className="flex flex-wrap items-center gap-1 border-t border-line bg-canvas/30 px-3 py-2 text-xs">
                    <form action={moveAccount}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="dir" value="up" />
                      <button disabled={i === 0} className="btn-ghost !px-1.5 !py-1 disabled:opacity-30" aria-label="Move earlier" title="Move earlier"><ArrowUp size={14} /></button></form>
                    <form action={moveAccount}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="dir" value="down" />
                      <button disabled={i === accounts.length - 1} className="btn-ghost !px-1.5 !py-1 disabled:opacity-30" aria-label="Move later" title="Move later"><ArrowDown size={14} /></button></form>
                    <span className="ml-auto flex gap-1">
                      {!st && (
                        <form action={deleteAccount}><input type="hidden" name="id" value={a.id} />
                          <SubmitButton className="btn-ghost !px-2 !py-1 !text-rose-600" confirm={`Delete ${a.name}?`}><Trash2 size={14} /> Delete</SubmitButton></form>
                      )}
                      <form action={toggleAccount}><input type="hidden" name="id" value={a.id} />
                        <SubmitButton className={`btn-ghost !px-2 !py-1 ${a.isActive ? "text-red-600" : "text-emerald-700"}`} confirm={a.isActive ? "Switch off this account? It won't be offered for new payments." : "Switch this account back on?"}><Power size={14} /> {a.isActive ? "Switch off" : "Switch on"}</SubmitButton></form>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <section className="card overflow-hidden xl:sticky xl:top-4">
          <header className="flex items-center gap-3 px-5 pb-1 pt-5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white"><Plus size={16} /></span>
            <div>
              <h2 className="font-bold leading-tight">Add an account</h2>
              <p className="text-xs text-muted">e.g. Main account, Auxiliary, Welfare, Building fund</p>
            </div>
          </header>
          <div className="p-5 pt-3">
            <ActionForm action={saveAccount} submit="Add account" submitClass="btn-primary w-full" confirm="Add this payment account?" className="space-y-3">
              <label className="block"><span className="label">Name</span><input name="name" required className="input" placeholder="e.g. Building fund" /></label>
              <label className="block"><span className="label">Bank details</span><input name="details" className="input" placeholder="Bank, branch, account number (optional)" /></label>
            </ActionForm>
          </div>
        </section>
      </div>
    </>
  );
}
