import { Trash2, Eye, Settings2 } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { deleteRole, saveRole } from "../actions";

export const metadata = { title: "Roles & offices" };

export default async function Roles() {
  await requireAdmin();
  const roles = await db.role.findMany({ orderBy: { name: "asc" }, include: { users: { include: { user: true } } } });
  return (
    <>
      <PageHeader title="Roles & offices" subtitle="Church offices used in approvals and permissions" />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <ul className="grid gap-4 md:grid-cols-2">
          {roles.map((r) => (
            <li key={r.id} className="card p-5">
              <details>
                <summary className="flex cursor-pointer list-none items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{r.name} <span className="font-mono text-[10px] text-muted">{r.key}</span></p>
                    <p className="text-xs text-muted">{r.description}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {r.oversight && <span className="chip bg-brand-50 text-brand-700"><Eye size={11} /> Sees all requests</span>}
                      {r.reportsAccess && <span className="chip bg-sky-50 text-sky-700">Analytics</span>}
                      {r.isAdmin && <span className="chip bg-rose-50 text-rose-700"><Settings2 size={11} /> Administrator</span>}
                    </div>
                    <p className="mt-3 text-xs text-muted">{r.users.length ? r.users.map((u) => u.user.name).join(", ") : "Vacant"}</p>
                  </div>
                  <span className="text-xs font-semibold text-brand-600">Edit</span>
                </summary>
                <ActionForm action={saveRole} submit="Save" className="mt-4 space-y-3 border-t border-line pt-4">
                  <input type="hidden" name="id" value={r.id} />
                  <label className="block"><span className="label">Name</span><input name="name" defaultValue={r.name} className="input" required /></label>
                  <label className="block"><span className="label">Description</span><input name="description" defaultValue={r.description ?? ""} className="input" /></label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="oversight" defaultChecked={r.oversight} disabled={r.system} className="accent-brand-600" /> Oversight: can see every request</label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="reportsAccess" defaultChecked={r.reportsAccess} disabled={r.system} className="accent-brand-600" /> Analytics: finance &amp; activity reports</label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isAdmin" defaultChecked={r.isAdmin} disabled={r.system} className="accent-brand-600" /> Administrator</label>
                </ActionForm>
                {!r.system && (
                  <form action={deleteRole} className="mt-2">
                    <input type="hidden" name="id" value={r.id} />
                    <SubmitButton className="btn-ghost !px-2 !py-1 text-xs !text-rose-600" confirm="Delete this role?"><Trash2 size={13} /> Delete role</SubmitButton>
                  </form>
                )}
              </details>
            </li>
          ))}
        </ul>
        <section className="card h-fit p-5">
          <h2 className="mb-4 font-bold">New role</h2>
          <ActionForm action={saveRole} submit="Create role" confirm="Create this role?" className="space-y-3">
            <label className="block"><span className="label">Name</span><input name="name" required className="input" placeholder="e.g. Head Deaconess" /></label>
            <label className="block"><span className="label">Description</span><input name="description" className="input" /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="oversight" className="accent-brand-600" /> Can see every request</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="reportsAccess" className="accent-brand-600" /> Can open Analytics</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isAdmin" className="accent-brand-600" /> Administrator</label>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
