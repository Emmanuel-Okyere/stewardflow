import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Plus, FileStack, Banknote, HandCoins } from "lucide-react";
import { requireOrg } from "@/lib/org";
import { bookPeriods, datesLabel, datesWhere, parseBook, parseDates } from "@/lib/finance-book";
import { FinanceBook } from "@/components/finance/FinanceBook";
import { requireUser } from "@/lib/auth";
import { db, icontains } from "@/lib/db";
import { visibleRequestsWhere } from "@/lib/access";
import { requestListInclude } from "@/lib/queries";
import { Empty, PageHeader } from "@/components/ui";
import { RequestList } from "@/components/RequestList";

import { SearchSelect } from "@/components/SearchSelect";
import { FilterBar, FilterField } from "@/components/FilterBar";
import { plural } from "@/lib/format";
export const metadata = { title: "Requests" };
const PAGE = 15;
const STATUSES = [["PENDING", "In review"], ["APPROVED", "Approved"], ["RETURNED", "Returned"], ["REJECTED", "Declined"], ["DRAFT", "Draft"], ["CANCELLED", "Cancelled"]] as const;

type SP = { scope?: string; status?: string; type?: string; dept?: string; q?: string; page?: string; view?: string } & Record<string, string | undefined>;

export default async function Requests({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  // Expense / income reports: administrators and the treasury only
  const view = user.canFinance && (sp.view === "expenses" || sp.view === "income") ? sp.view : null;
  if (view) return <FinanceView user={user} sp={sp} view={view} />;

  const dates = parseDates(sp);
  const filters: Prisma.RequestWhereInput[] = [visibleRequestsWhere(user), datesWhere(dates)];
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
  const link = (extra: SP) => {
    const u = new URLSearchParams(Object.entries({ ...sp, ...extra }).filter(([, v]) => v) as [string, string][]);
    return u.size ? `/requests?${u}` : "/requests";
  };
  const qs = (p: number) => link({ page: String(p) });
  const periods = [{ label: "All time", from: "", to: "" }, ...bookPeriods()];
  const chips = [
    ["status", STATUSES.find(([v]) => v === sp.status)?.[1]],
    ["type", types.find((t) => t.key === sp.type)?.name],
    ["dept", depts.find((d) => d.id === sp.dept)?.name],
  ].flatMap(([k, label]) => (label ? [{ label, href: link({ [k!]: "", page: "" }) }] : []));
  // the chosen dates stay when switching between All and My requests
  const kept = new URLSearchParams(Object.entries(dates).filter(([k, v]) => v && (k !== "basis" || v !== "submitted"))).toString();

  return (
    <>
      <PageHeader
        title="Requests"
        subtitle={user.hasOversight ? "All departments" : "You and your departments"}
        actions={<Link href="/requests/new" className="btn-primary"><Plus size={17} /> New request</Link>}
      />
      <div className="card overflow-hidden">
        <Tabs active={sp.scope === "mine" ? "mine" : "all"} finance={user.canFinance} dates={kept} />
        <FilterBar
          hidden={{ scope: sp.scope }}
          q={sp.q ?? ""}
          placeholder="Search requests"
          dates={{
            from: dates.from, to: dates.to, periods, basis: dates.basis === "submitted" ? "" : dates.basis,
            label: datesLabel(dates.from, dates.to, periods, { submitted: "", approved: "Approved", paid: "Paid" }[dates.basis]),
            basisOptions: [["", "Date raised"], ["approved", "Date approved"], ["paid", "Date paid or received"]],
          }}
          clearHref={link({ type: "", status: "", dept: "", page: "" })}
          chips={chips}
          result={plural(total, "request")}
        >
          <FilterField label="Status">
            <select key={sp.status} name="status" defaultValue={sp.status ?? ""} aria-label="Status" className="input">
              <option value="">Any status</option>
              {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </FilterField>
          <FilterField label="Type">
            <SearchSelect key={sp.type} name="type" defaultValue={sp.type ?? ""} aria-label="Type" className="input">
              <option value="">All types</option>
              {types.map((t) => <option key={t.id} value={t.key}>{t.name}</option>)}
            </SearchSelect>
          </FilterField>
          <div className="sm:col-span-2">
            <FilterField label="Department">
              <SearchSelect key={sp.dept} name="dept" defaultValue={sp.dept ?? ""} aria-label="Department" className="input">
                <option value="">All departments</option>
                {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </SearchSelect>
            </FilterField>
          </div>
        </FilterBar>
        {rows.length === 0 ? (
          <Empty title="No requests match" icon={FileStack} />
        ) : (
          <RequestList rows={rows} basis={dates.from || dates.to ? dates.basis : "submitted"} />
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

/** Tabs across the top of the Requests page; the two reports only for administrators and the treasury */
function Tabs({ active, finance, dates = "" }: { active: string; finance: boolean; dates?: string }) {
  const tabs = [
    { key: "all", label: "All requests", href: dates ? `/requests?${dates}` : "/requests" },
    { key: "mine", label: "My requests", href: `/requests?scope=mine${dates ? `&${dates}` : ""}` },
    ...(finance
      ? [
          { key: "expenses", label: "Expense report", href: "/requests?view=expenses", Icon: Banknote },
          { key: "income", label: "Income report", href: "/requests?view=income", Icon: HandCoins },
        ]
      : []),
  ];
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-line px-3 pt-3 [scrollbar-width:none]">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-t-lg border-b-2 px-3 pb-2.5 text-sm font-semibold ${
            active === t.key ? "border-brand-600 text-brand-700" : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {"Icon" in t && t.Icon && <t.Icon size={15} />}
          {t.label}
        </Link>
      ))}
    </div>
  );
}

async function FinanceView({ user, sp, view }: { user: Awaited<ReturnType<typeof requireUser>>; sp: SP; view: "expenses" | "income" }) {
  const org = await requireOrg();
  const f = parseBook(sp, view === "expenses" ? "expense" : "income");
  return (
    <>
      <PageHeader
        title="Requests"
        subtitle={view === "expenses" ? "Expense requests and payments for any period" : "Income recorded and received for any period"}
        actions={<Link href="/requests/new" className="btn-primary"><Plus size={17} /> New request</Link>}
      />
      <div className="card overflow-hidden">
        <Tabs active={view} finance={user.canFinance} />
        <FinanceBook f={f} currency={org.currency} />
      </div>
    </>
  );
}
