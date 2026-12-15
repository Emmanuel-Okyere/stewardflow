import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { POSITIONS, positionLabel } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { createMember } from "../../actions";

import { SearchSelect } from "@/components/SearchSelect";
export const metadata = { title: "Onboard member" };

export default async function NewMember() {
  await requireAdmin();
  const org = await requireOrg();
  const [roles, depts, leaders] = await Promise.all([
    db.role.findMany({ orderBy: { name: "asc" } }),
    db.department.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    db.user.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Add member" subtitle="They'll get a link to set a password and add their signature." back={{ href: "/admin/members", label: "Members" }} />
      <ActionForm action={createMember} confirm="Create this member?" submit="Create member" className="card max-w-3xl space-y-5 p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
          <div><label className="label">Title</label><input name="title" className="input" placeholder="Elder" /></div>
          <div><label className="label">Full name *</label><input name="name" required className="input" /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">Email *</label><input name="email" type="email" required className="input" /></div>
          <div><label className="label">Mobile number</label><input name="phone" type="tel" className="input" placeholder="024 412 3456" /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Department</label>
            <SearchSelect name="departmentId" className="input"><option value="">— None yet —</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</SearchSelect>
          </div>
          <div>
            <label className="label">Position</label>
            <select name="position" className="input">{POSITIONS.map((p) => <option key={p} value={p}>{positionLabel[p]}</option>)}</select>
          </div>
        </div>
        <div>
          <label className="label">{org.lineManagerLabel} (personal override)</label>
          <SearchSelect name="reportsToId" className="input"><option value="">Use the department&apos;s {org.lineManagerLabel}</option>{leaders.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</SearchSelect>
        </div>
        <fieldset>
          <legend className="label">Roles</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {roles.map((r) => (
              <label key={r.id} className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line p-3 text-sm hover:bg-brand-50/50">
                <input type="checkbox" name="roles" value={r.id} className="mt-0.5 h-4 w-4 accent-brand-600" />
                <span><b>{r.name}</b><span className="block text-xs text-muted">{r.description}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center gap-2.5 text-sm font-medium">
          <input type="checkbox" name="invite" defaultChecked className="h-4 w-4 accent-brand-600" /> Send invite now
        </label>
      </ActionForm>
    </>
  );
}
