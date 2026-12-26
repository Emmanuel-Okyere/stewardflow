import { X, Plus, Trash2 } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { Avatar, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { addCommitteeMember, deleteCommittee, removeCommitteeMember, saveCommittee } from "../planning-actions";

import { SearchSelect } from "@/components/SearchSelect";
export const metadata = { title: "Committees" };

const KIND: Record<string, string> = { BUDGET: "Reviews budgets", PROGRAMME: "Reviews programmes", GENERAL: "General" };

export default async function Committees() {
  await requireAdmin();
  const [committees, users] = await Promise.all([
    db.committee.findMany({ orderBy: { name: "asc" }, include: { members: { include: { user: true }, orderBy: { isChair: "desc" } } } }),
    db.user.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return (
    <>
      <PageHeader title="Committees" subtitle="Members can see every department's plans and review their part" />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="grid gap-4 md:grid-cols-2">
          {committees.map((c) => (
            <section key={c.id} className="card p-5">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold">{c.name}</p>
                  <p className="text-xs text-muted">{KIND[c.kind]}{c.description ? ` · ${c.description}` : ""}</p>
                </div>
                <form action={deleteCommittee}>
                  <input type="hidden" name="id" value={c.id} />
                  <SubmitButton className="btn-ghost !p-1.5 !text-rose-600" confirm={`Delete ${c.name}?`}><Trash2 size={15} /></SubmitButton>
                </form>
              </div>
              <ul className="mb-3 space-y-2">
                {c.members.map((m) => (
                  <li key={m.userId} className="flex items-center gap-2.5">
                    <Avatar name={m.user.name} size={28} />
                    <span className="flex-1 text-sm font-medium">{m.user.name}</span>
                    {m.isChair && <span className="chip bg-brand-50 text-brand-700">Chairperson</span>}
                    <form action={removeCommitteeMember}>
                      <input type="hidden" name="committeeId" value={c.id} />
                      <input type="hidden" name="userId" value={m.userId} />
                      <button className="rounded p-1 text-muted hover:bg-rose-50 hover:text-rose-600" aria-label={`Remove ${m.user.name}`}><X size={14} /></button>
                    </form>
                  </li>
                ))}
                {c.members.length === 0 && <li className="text-sm text-muted">No members yet</li>}
              </ul>
              <form action={addCommitteeMember} className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                <input type="hidden" name="committeeId" value={c.id} />
                <div className="w-full">
                  <SearchSelect name="userId" required defaultValue="" className="input !py-1.5">
                    <option value="" disabled>Add member…</option>
                    {users.filter((u) => !c.members.some((m) => m.userId === u.id)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </SearchSelect>
                </div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-muted"><input type="checkbox" name="isChair" className="h-4 w-4 accent-brand-600" /> Make chairperson</label>
                <SubmitButton className="btn-secondary ml-auto !py-1.5" confirm="Add this person to the committee?"><Plus size={14} /> Add</SubmitButton>
              </form>
            </section>
          ))}
        </div>
        <section className="card h-fit p-5">
          <h2 className="mb-4 font-bold">New committee</h2>
          <ActionForm action={saveCommittee} confirm="Create this committee?" submit="Create committee" className="space-y-3">
            <label className="block"><span className="label">Name</span><input name="name" required className="input" placeholder="e.g. Finance Committee" /></label>
            <select name="kind" className="input">
              <option value="BUDGET">Reviews budgets</option>
              <option value="PROGRAMME">Reviews programmes</option>
              <option value="GENERAL">General</option>
            </select>
            <label className="block"><span className="label">Description</span><input name="description" className="input" /></label>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
