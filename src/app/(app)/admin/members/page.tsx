import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { UserPlus, Search, PenLine, Users } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db, icontains } from "@/lib/db";
import { positionLabel } from "@/lib/format";
import { Avatar, Empty, PageHeader } from "@/components/ui";

import { SearchSelect } from "@/components/SearchSelect";
import { LiveFilterForm } from "@/components/LiveFilterForm";
export const metadata = { title: "Members" };

export default async function Members({ searchParams }: { searchParams: Promise<{ q?: string; dept?: string; role?: string; status?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const where: Prisma.UserWhereInput = {
    ...(sp.q ? { OR: [{ name: icontains(sp.q) }, { email: icontains(sp.q) }, { phone: icontains(sp.q) }] } : {}),
    ...(sp.dept ? { memberships: { some: { departmentId: sp.dept, isActive: true } } } : {}),
    ...(sp.role ? { roles: { some: { roleId: sp.role } } } : {}),
    ...(sp.status === "inactive" ? { isActive: false } : sp.status === "nosig" ? { signatureKey: null, isActive: true } : sp.status === "invited" ? { passwordHash: null } : { isActive: true }),
  };
  const [users, depts, roles] = await Promise.all([
    db.user.findMany({
      where,
      include: { roles: { include: { role: true } }, memberships: { where: { isActive: true }, include: { department: true } }, reportsTo: true },
      orderBy: { name: "asc" },
    }),
    db.department.findMany({ orderBy: { name: "asc" } }),
    db.role.findMany({ orderBy: { name: "asc" } }),
  ]);
  return (
    <>
      <PageHeader
        title="Members"
        subtitle={`${users.length} ${sp.status === "inactive" ? "inactive" : ""} member${users.length === 1 ? "" : "s"}`}
        actions={<Link href="/admin/members/new" className="btn-primary"><UserPlus size={17} /> Add member</Link>}
      />
      <div className="card overflow-hidden">
        <LiveFilterForm className="flex flex-wrap gap-2 border-b border-line p-3">
          <label className="relative min-w-[200px] flex-[2_1_220px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input name="q" defaultValue={sp.q} placeholder="Search members" className="input !pl-9" />
          </label>
          <SearchSelect name="dept" defaultValue={sp.dept ?? ""} className="input flex-1 sm:!w-auto"><option value="">All departments</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</SearchSelect>
          <SearchSelect name="role" defaultValue={sp.role ?? ""} className="input flex-1 sm:!w-auto"><option value="">All roles</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</SearchSelect>
          <select name="status" defaultValue={sp.status ?? ""} className="input flex-1 sm:!w-auto">
            <option value="">Active</option><option value="nosig">Missing signature</option><option value="invited">Invite pending</option><option value="inactive">Inactive</option>
          </select>
        </LiveFilterForm>
        {users.length === 0 ? <Empty title="No members match" icon={Users} /> : (
          <ul className="divide-y divide-line">
            {users.map((u) => (
              <li key={u.id}>
                <Link href={`/admin/members/${u.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3.5 hover:bg-brand-50/40 sm:flex-nowrap sm:px-5">
                  <Avatar name={u.name} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{u.title ? `${u.title} ` : ""}{u.name}</p>
                    <p className="truncate text-xs text-muted">{u.email}{u.reportsTo ? ` · reports to ${u.reportsTo.name}` : ""}</p>
                  </div>
                  <div className="flex w-full flex-wrap gap-1.5 sm:w-auto sm:max-w-[45%] sm:justify-end">
                    {u.roles.map((r) => <span key={r.roleId} className="chip bg-brand-50 text-brand-700">{r.role.name}</span>)}
                    {u.memberships.map((m) => (
                      <span key={m.id} className="chip bg-slate-100 text-slate-600" title={positionLabel[m.position]}>
                        <span className="h-2 w-2 rounded-full" style={{ background: m.department.color }} />{m.department.code}{m.position !== "MEMBER" ? ` · ${positionLabel[m.position]}` : ""}
                      </span>
                    ))}
                    {!u.passwordHash && <span className="chip bg-amber-50 text-amber-700">Invited</span>}
                    {!u.signatureKey && <span className="chip bg-rose-50 text-rose-600"><PenLine size={11} /> No signature</span>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
