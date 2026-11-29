import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Plus, Search, FileStack } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db, icontains } from "@/lib/db";
import { visibleRequestsWhere } from "@/lib/access";
import { requestListInclude } from "@/lib/queries";
import { Empty, PageHeader } from "@/components/ui";
import { RequestList } from "@/components/RequestList";

import { SearchSelect } from "@/components/SearchSelect";
import { LiveFilterForm } from "@/components/LiveFilterForm";
export const metadata = { title: "Requests" };
const PAGE = 15;

type SP = { scope?: string; status?: string; type?: string; dept?: string; q?: string; page?: string };

export default async function Requests({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);

  const filters: Prisma.RequestWhereInput[] = [visibleRequestsWhere(user)];
  if (sp.scope === "mine") filters.push({ requesterId: user.id });
  if (sp.status) filters.push({ status: sp.status });
  else filters.push({ OR: [{ status: { not: "DRAFT" } }, { requesterId: user.id }] });
  if (sp.type) filters.push({ type: { key: sp.type } });
  if (sp.dept) filters.push({ departmentId: sp.dept });
  if (sp.q) filters.push({ OR: [{ title: icontains(sp.q) }, { refNo: icontains(sp.q) }, { payee: icontains(sp.q) }] });
  const where = { AND: filters };

  const [rows, total, types, depts] = await Promise.all([
    db.request.findMany({ where, include: requestListInclude, orderBy: { updatedAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE }),
    db.request.count({ where }),
    db.requestType.findMany({ orderBy: { sortOrder: "asc" } }),
    db.department.findMany({
      where: user.hasOversight ? { isActive: true } : { id: { in: [...user.departmentIds, ...user.elderDepartmentIds] } },
      orderBy: { name: "asc" },
    }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (p: number) => {
    const u = new URLSearchParams(Object.entries({ ...sp, page: String(p) }).filter(([, v]) => v) as [string, string][]);
    return `/requests?${u}`;
  };

  const tabs = [
    { label: "All requests", scope: "" },
    { label: "My requests", scope: "mine" },
  ];

  return (
    <>
      <PageHeader
        title="Requests"
        subtitle={user.hasOversight ? "All departments" : "You and your departments"}
        actions={<Link href="/requests/new" className="btn-primary"><Plus size={17} /> New request</Link>}
      />
      <div className="card overflow-hidden">
        <div className="flex gap-1 border-b border-line px-3 pt-3">
          {tabs.map((t) => (
            <Link
              key={t.label}
              href={t.scope ? `/requests?scope=${t.scope}` : "/requests"}
              className={`rounded-t-lg border-b-2 px-3 pb-2.5 text-sm font-semibold ${
                (sp.scope ?? "") === t.scope ? "border-brand-600 text-brand-700" : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {t.label}
            </Link>
          ))}
        </div>
        <LiveFilterForm className="flex flex-wrap gap-2 border-b border-line p-3">
          {sp.scope && <input type="hidden" name="scope" value={sp.scope} />}
          <label className="relative min-w-[200px] flex-[2_1_220px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input name="q" defaultValue={sp.q} placeholder="Search requests" className="input !pl-9" />
          </label>
          <SearchSelect name="type" defaultValue={sp.type ?? ""} className="input flex-1 sm:!w-auto">
            <option value="">All types</option>
            {types.map((t) => <option key={t.id} value={t.key}>{t.name}</option>)}
          </SearchSelect>
          <select name="status" defaultValue={sp.status ?? ""} className="input flex-1 sm:!w-auto">
            <option value="">Any status</option>
            {[["PENDING", "In review"], ["APPROVED", "Approved"], ["RETURNED", "Returned"], ["REJECTED", "Declined"], ["DRAFT", "Draft"], ["CANCELLED", "Cancelled"]].map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
          <SearchSelect name="dept" defaultValue={sp.dept ?? ""} className="input flex-1 sm:!w-auto">
            <option value="">All departments</option>
            {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </SearchSelect>
        </LiveFilterForm>
        {rows.length === 0 ? (
          <Empty title="No requests match" icon={FileStack} />
        ) : (
          <RequestList rows={rows} />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-sm">
          <span className="text-muted">{total} request{total === 1 ? "" : "s"} · page {page} of {pages}</span>
          <div className="flex gap-1">
            {[["First", 1], ["Previous", page - 1], ["Next", page + 1], ["Last", pages]].map(([l, p]) => {
              const disabled = (p as number) < 1 || (p as number) > pages || p === page;
              return disabled ? (
                <span key={l} className="rounded-lg border border-line px-3 py-1.5 text-muted/50">{l}</span>
              ) : (
                <Link key={l} href={qs(p as number)} className="rounded-lg border border-line px-3 py-1.5 font-semibold text-brand-600 hover:bg-brand-50">{l}</Link>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
