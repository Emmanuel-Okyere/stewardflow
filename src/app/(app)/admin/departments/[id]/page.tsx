import Link from "next/link";
import { notFound } from "next/navigation";
import { X, Plus } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { date, POSITIONS, positionLabel } from "@/lib/format";
import { Avatar, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { addMembership, endMembership, saveDepartment } from "../../actions";

import { SearchSelect } from "@/components/SearchSelect";
export const metadata = { title: "Department" };

export default async function Department({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const org = await requireOrg();
  const { id } = await params;
  const d = await db.department.findUnique({
    where: { id },
    include: { memberships: { include: { user: true }, orderBy: [{ isActive: "desc" }, { position: "asc" }] } },
  });
  if (!d) notFound();
  const users = await db.user.findMany({ where: { isActive: true }, orderBy: { name: "asc" } });
  const active = d.memberships.filter((m) => m.isActive);
  const past = d.memberships.filter((m) => !m.isActive && !m.incoming);
  const order = (p: string) => POSITIONS.indexOf(p as never);

  return (
    <>
      <PageHeader title={d.name} subtitle={<span className="font-mono">{d.code}</span>} back={{ href: "/admin/departments", label: "Departments" }} />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="font-bold">Current members ({active.length})</h2>
          </div>
          <ul className="divide-y divide-line">
            {active.sort((a, b) => order(a.position) - order(b.position)).map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                <Avatar name={m.user.name} size={34} />
                <Link href={`/admin/members/${m.userId}`} className="min-w-0 flex-1">
                  <p className="truncate font-semibold hover:underline">{m.user.name}</p>
                  <p className="text-xs text-muted">{positionLabel[m.position]} · since {date(m.startDate)}</p>
                </Link>
                <form action={endMembership}>
                  <input type="hidden" name="id" value={m.id} />
                  <SubmitButton className="btn-ghost !px-2 !py-1 !text-rose-600" confirm={`Remove ${m.user.name} from ${d.name}?`}><X size={15} /></SubmitButton>
                </form>
              </li>
            ))}
          </ul>
          <form action={addMembership} className="flex flex-wrap gap-2 border-t border-line bg-canvas/60 p-4">
            <input type="hidden" name="departmentId" value={d.id} />
            <div className="min-w-0 flex-1 basis-56">
              <SearchSelect name="userId" required defaultValue="" className="input !py-2">
                <option value="" disabled>Add a member…</option>
                {users.filter((u) => !active.some((m) => m.userId === u.id)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </SearchSelect>
            </div>
            <select name="position" className="input !w-auto !py-2">{POSITIONS.map((p) => <option key={p} value={p}>{positionLabel[p]}</option>)}</select>
            <SubmitButton className="btn-secondary !py-2" confirm="Add this person to the department?"><Plus size={15} /> Add</SubmitButton>
          </form>
          {past.length > 0 && (
            <details className="border-t border-line px-5 py-4 text-sm">
              <summary className="cursor-pointer font-semibold text-muted">Past members ({past.length})</summary>
              <ul className="mt-2 space-y-1 text-muted">
                {past.map((m) => <li key={m.id}>{m.user.name} · {positionLabel[m.position]} · {date(m.startDate)} – {date(m.endDate)}</li>)}
              </ul>
            </details>
          )}
        </section>
        <section className="card h-fit p-5">
          <h2 className="mb-4 font-bold">Settings</h2>
          <ActionForm action={saveDepartment} submit="Save">
            <input type="hidden" name="id" value={d.id} />
            <div><label className="label">Name</label><input name="name" defaultValue={d.name} required className="input" /></div>
            <div className="grid grid-cols-[1fr_64px] gap-2">
              <div><label className="label">Code</label><input name="code" defaultValue={d.code} required className="input uppercase" /></div>
              <div><label className="label">Colour</label><input name="color" type="color" defaultValue={d.color} className="input !h-[42px] !p-1" /></div>
            </div>
            <div>
              <label className="label">{org.lineManagerLabel}</label>
              <SearchSelect name="elderInChargeId" defaultValue={d.elderInChargeId ?? ""} className="input">
                <option value="">— Not set —</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </SearchSelect>
            </div>
            <div><label className="label">Description</label><textarea name="description" defaultValue={d.description ?? ""} rows={3} className="input" /></div>
            <label className="flex gap-2.5 text-sm font-medium">
              <input type="checkbox" name="spendsForOthers" defaultChecked={d.spendsForOthers} className="mt-0.5 h-4 w-4 accent-brand-600" />
              <span>Spends for other departments<span className="block text-xs font-normal text-muted">Its expenses ask which department the money is for, e.g. Administration</span></span>
            </label>
            <label className="flex gap-2.5 text-sm font-medium">
              <input type="checkbox" name="ownDeposit" defaultChecked={d.ownDeposit} className="mt-0.5 h-4 w-4 accent-brand-600" />
              <span>Banked separately<span className="block text-xs font-normal text-muted">Its income gets its own deposit instead of going with Auxiliary, e.g. Welfare, Saints Support Fund</span></span>
            </label>
            <label className="flex items-center gap-2.5 text-sm font-medium"><input type="checkbox" name="isActive" defaultChecked={d.isActive} className="h-4 w-4 accent-brand-600" /> Active</label>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
