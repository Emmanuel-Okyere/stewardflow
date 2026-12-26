import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { plural } from "@/lib/format";
import { PageHeader, TypeIcon } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { TYPE_ICONS } from "@/components/ui";
import { saveRequestType } from "../actions";

export const metadata = { title: "Workflows" };

export default async function Workflows() {
  await requireAdmin();
  const types = await db.requestType.findMany({
    orderBy: { sortOrder: "asc" },
    include: { steps: { orderBy: { order: "asc" } }, creators: { include: { role: true } }, _count: { select: { requests: true } } },
  });
  return (
    <>
      <PageHeader title="Workflows" subtitle="Request types and their approval steps" />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <ul className="space-y-3">
          {types.map((t) => (
            <li key={t.id}>
              <Link href={`/admin/workflows/${t.id}`} className={`card flex items-center gap-4 p-4 transition hover:-translate-y-0.5 sm:p-5 ${t.isActive ? "" : "opacity-60"}`}>
                <TypeIcon name={t.icon} color={t.color} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{t.name} <span className="ml-1 font-mono text-xs text-muted">{t.prefix}</span>{!t.isActive && <span className="ml-2 chip bg-slate-100 text-slate-500">Inactive</span>}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1 text-xs">
                    {t.steps.map((s, i) => (
                      <span key={s.id} className="flex items-center gap-1">
                        {i > 0 && <span className="text-muted">→</span>}
                        <span className="rounded-md bg-brand-50 px-2 py-0.5 font-semibold text-brand-700">{s.name}</span>
                      </span>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-muted">
                    Raised by {t.creators.length ? t.creators.map((c) => c.role.name).join(", ") : "anyone"} · {plural(t._count.requests, "request")}
                  </p>
                </div>
                <ChevronRight className="text-muted" />
              </Link>
            </li>
          ))}
        </ul>
        <section className="card h-fit p-5">
          <h2 className="mb-1 font-bold">New request type</h2>
          <p className="mb-4 text-xs text-muted">e.g. Cash advance, Welfare support</p>
          <ActionForm action={saveRequestType} submit="Create" confirm="Create this request type?">
            <label className="block"><span className="label">Name</span><input name="name" required className="input" /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className="label">Prefix</span><input name="prefix" required maxLength={5} className="input uppercase" placeholder="e.g. ADV" /></label>
              <label className="block"><span className="label">Category</span><select name="category" className="input"><option value="EXPENSE">Expense</option><option value="INCOME">Income</option><option value="GENERAL">General</option></select></label>
            </div>
            <div className="grid grid-cols-[1fr_64px] gap-2">
              <select name="icon" className="input">{Object.keys(TYPE_ICONS).map((k) => <option key={k}>{k}</option>)}</select>
              <input name="color" type="color" defaultValue="#1f4e8c" className="input !h-[42px] !p-1" />
            </div>
            <textarea name="description" rows={2} className="input" placeholder="Short description" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="hasAmount" defaultChecked className="accent-brand-600" /> Has an amount</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="hasLineItems" defaultChecked className="accent-brand-600" /> Use line items</label>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
