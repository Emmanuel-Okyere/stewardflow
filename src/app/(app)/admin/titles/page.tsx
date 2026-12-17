import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Pencil, Plus, Power, Search, Type } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { saveRequestTitle, toggleRequestTitle } from "../actions";

export const metadata = { title: "Request titles" };

const CATS = [
  { key: "EXPENSE", label: "Expense titles", Icon: ArrowUpRight, tone: "text-rose-600", chip: "bg-rose-50 text-rose-700 ring-rose-200" },
  { key: "INCOME", label: "Income titles", Icon: ArrowDownLeft, tone: "text-emerald-600", chip: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
];

export default async function Titles({ searchParams }: { searchParams: Promise<{ cat?: string; q?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const cat = CATS.find((c) => c.key === sp.cat) ?? CATS[0]!;
  const q = (sp.q ?? "").trim();
  const [titles, counts] = await Promise.all([
    db.requestTitle.findMany({
      where: { category: cat.key, ...(q ? { title: { contains: q, mode: "insensitive" as const } } : {}) },
      orderBy: [{ isActive: "desc" }, { uses: "desc" }, { title: "asc" }],
    }),
    db.requestTitle.groupBy({ by: ["category"], where: { isActive: true }, _count: { _all: true } }),
  ]);
  const count = (k: string) => counts.find((c) => c.category === k)?._count._all ?? 0;
  const on = titles.filter((t) => t.isActive), off = titles.filter((t) => !t.isActive);

  return (
    <>
      <PageHeader title="Request titles" subtitle="The titles offered while people type an expense or income title" />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <nav className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {CATS.map((c) => (
            <Link key={c.key} href={`/admin/titles?cat=${c.key}`}
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold ${c.key === cat.key ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
              <c.Icon size={15} className={c.tone} /> {c.label}
              <span className="rounded-full bg-slate-100 px-1.5 text-[11px] text-muted">{count(c.key)}</span>
            </Link>
          ))}
        </nav>
        <form className="relative ml-auto w-full sm:w-72">
          <input type="hidden" name="cat" value={cat.key} />
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input name="q" defaultValue={q} placeholder="Find a title" className="input h-9 pl-9 text-sm" />
        </form>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="card overflow-hidden">
          {on.length === 0 && off.length === 0 ? (
            <p className="p-5 text-sm text-muted">{q ? `No title matches "${q}".` : "No titles yet. They're added as people save requests, or you can add some here."}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {[...on, ...off].map((t) => (
                <li key={t.id} className={t.isActive ? "" : "bg-slate-50/70"}>
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3 hover:bg-slate-50">
                      <Type size={15} className={t.isActive ? cat.tone : "text-slate-300"} />
                      <div className="min-w-0 flex-1">
                        <div className={`truncate font-semibold ${t.isActive ? "text-ink" : "text-muted line-through"}`}>{t.title}</div>
                        {!t.isActive && <div className="text-[11px] text-muted">Not offered</div>}
                      </div>
                      <Pencil size={14} className="text-muted group-open:text-brand-600" />
                    </summary>
                    <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-4">
                      <ActionForm action={saveRequestTitle} className="space-y-3" submit="Save title" submitClass="btn-primary" confirm="Save this title?">
                        <input type="hidden" name="id" value={t.id} />
                        <div>
                          <label className="label">Title</label>
                          <input name="title" required defaultValue={t.title} className="input" />
                        </div>
                        <label className="flex items-start gap-2 text-sm">
                          <input type="checkbox" name="renamePast" className="mt-0.5" />
                          <span>Also rename past requests with this title</span>
                        </label>
                        <p className="text-xs text-muted">Typing the name of another title merges the two.</p>
                      </ActionForm>
                      <form action={toggleRequestTitle} className="mt-3 border-t border-slate-200 pt-3">
                        <input type="hidden" name="id" value={t.id} />
                        <SubmitButton className="btn-secondary text-sm" confirm={t.isActive ? `Stop offering "${t.title}"? Past requests keep it.` : `Offer "${t.title}" again?`}>
                          <Power size={14} /> {t.isActive ? "Stop offering it" : "Offer it again"}
                        </SubmitButton>
                      </form>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside>
          <section className="card p-5 lg:sticky lg:top-6">
            <h2 className="mb-3 flex items-center gap-2 font-bold"><Plus size={18} className={cat.tone} /> Add a title</h2>
            <ActionForm action={saveRequestTitle} className="space-y-3" submit="Add title" submitClass="btn-primary w-full" confirm={false}>
              <input type="hidden" name="category" value={cat.key} />
              <div>
                <label className="label">{cat.key === "INCOME" ? "Income title" : "Expense title"}</label>
                <input name="title" required className="input" placeholder={cat.key === "INCOME" ? "e.g. Harvest proceeds" : "e.g. Transport to district office"} />
              </div>
            </ActionForm>
            <p className="mt-3 text-xs text-muted">Titles are tidied automatically, e.g. &ldquo;transport to district office&rdquo; becomes &ldquo;Transport to District Office&rdquo;.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
