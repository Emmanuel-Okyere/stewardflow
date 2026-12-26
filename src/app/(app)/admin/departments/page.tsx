import Link from "next/link";
import { Users, ShieldCheck } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { saveDepartment } from "../actions";

import { SearchSelect } from "@/components/SearchSelect";
export const metadata = { title: "Departments" };

export default async function Departments() {
  await requireAdmin();
  const org = await requireOrg();
  const [depts, elders] = await Promise.all([
    db.department.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      include: {
        elderInCharge: true,
        memberships: { where: { isActive: true }, include: { user: true } },
        _count: { select: { requests: true } },
      },
    }),
    db.user.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Departments" subtitle="Ministries and who oversees them" />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="grid gap-4 sm:grid-cols-2">
          {depts.map((d) => {
            const head = d.memberships.find((m) => m.position === "HEAD");
            return (
              <Link key={d.id} href={`/admin/departments/${d.id}`} className={`card group overflow-hidden transition hover:-translate-y-0.5 ${d.isActive ? "" : "opacity-60"}`}>
                <div className="h-1.5" style={{ background: d.color }} />
                <div className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold">{d.name}</p>
                      <p className="font-mono text-xs text-muted">{d.code}{!d.isActive && " · inactive"}</p>
                    </div>
                    <span className="chip bg-canvas text-muted"><Users size={12} /> {d.memberships.length}</span>
                  </div>
                  <dl className="mt-4 space-y-1.5 text-sm">
                    <div className="flex justify-between gap-2"><dt className="flex items-center gap-1.5 text-muted"><ShieldCheck size={14} /> {org.lineManagerLabel}</dt><dd className="truncate font-semibold">{d.elderInCharge?.name ?? <span className="text-rose-500">Not set</span>}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-muted">Head</dt><dd className="truncate font-semibold">{head?.user.name ?? "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-muted">Requests</dt><dd className="font-semibold">{d._count.requests}</dd></div>
                  </dl>
                </div>
              </Link>
            );
          })}
        </div>
        <section className="card h-fit p-5">
          <h2 className="mb-4 font-bold">Add department</h2>
          <ActionForm action={saveDepartment} submit="Create department" confirm="Create this department?">
            <label className="block"><span className="label">Name</span><input name="name" required className="input" placeholder="e.g. Youth Ministry" /></label>
            <div className="grid grid-cols-[1fr_64px] gap-2">
              <label className="block"><span className="label">Code</span><input name="code" required className="input uppercase" placeholder="e.g. YTH" maxLength={8} /></label>
              <label className="block"><span className="label">Colour</span><input name="color" type="color" defaultValue="#1f4e8c" className="input !h-[42px] !p-1" /></label>
            </div>
            <SearchSelect name="elderInChargeId" className="input">
              <option value="">{org.lineManagerLabel}…</option>
              {elders.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </SearchSelect>
            <textarea name="description" rows={2} className="input" placeholder="Description (optional)" />
          </ActionForm>
        </section>
      </div>
    </>
  );
}
