import { ArrowUp, ArrowDown, Power } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { SplitTag } from "@/components/offerings/SplitTag";
import { SearchSelect } from "@/components/SearchSelect";
import { moveOfferingItem, saveOfferingItem, toggleOfferingItem } from "../actions";

export const metadata = { title: "Offering items" };

type Dept = { id: string; name: string };
function Fields({ item, depts }: { item?: { id: string; name: string; kind: string; localPct: number; conferencePct: number; districtPct: number; departmentId: string | null }; depts: Dept[] }) {
  return (
    <>
      {item && <input type="hidden" name="id" value={item.id} />}
      <input name="name" defaultValue={item?.name} required className="input !py-2 font-semibold sm:col-span-2 lg:col-span-1" aria-label="Name" placeholder="e.g. Camp Meeting offering" />
      <select name="kind" defaultValue={item?.kind ?? "OCCASIONAL"} className="input !py-2" aria-label="When it appears">
        <option value="REGULAR">Every week</option>
        <option value="OCCASIONAL">When there is one</option>
      </select>
      <div className="grid grid-cols-3 gap-1.5">
        {([["localPct", "Local"], ["conferencePct", "Conf."], ["districtPct", "District"]] as const).map(([n, l]) => (
          <label key={n} className="relative">
            <span className="pointer-events-none absolute left-2 top-0.5 text-[9px] font-bold uppercase tracking-wider text-muted">{l}</span>
            <input name={n} type="number" min={0} max={100} step="0.01" defaultValue={item ? item[n] : n === "localPct" ? 100 : 0} className="input !pb-1 !pt-3.5 text-right tabular-nums" />
          </label>
        ))}
      </div>
      {item && (
        <label className="flex items-start gap-2 text-xs text-muted sm:col-span-2 lg:col-span-3">
          <input type="checkbox" name="applyToPast" className="mt-0.5 h-4 w-4 accent-brand-600" />
          <span><b className="text-ink">Also update weeks already entered</b> with these percentages. Leave unticked to change only weeks entered from now on.</span>
        </label>
      )}
      <label className="text-xs font-semibold text-muted sm:col-span-2 lg:col-span-3">Recorded by department
        <SearchSelect name="departmentId" defaultValue={item?.departmentId ?? ""} className="input mt-1 !py-2">
          <option value="">— Entered by the treasurer —</option>
          {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </SearchSelect>
      </label>
    </>
  );
}

export default async function OfferingItems() {
  await requireAdmin();
  const [items, depts] = await Promise.all([
    db.offeringItem.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { entries: true } }, department: { select: { name: true } } } }),
    db.department.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return (
    <>
      <PageHeader title="Offering items" subtitle="What's collected each week and how each is shared between Local, Conference and District" />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <section className="card overflow-hidden">
          <ul className="divide-y divide-line">
            {items.map((it, i) => (
              <li key={it.id} className={`px-4 py-3 ${it.isActive ? "" : "bg-canvas/60"}`}>
                <ActionForm action={saveOfferingItem} className="grid items-start gap-2 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1.3fr_auto]" submit="Save" submitClass="btn-secondary !py-2">
                  <Fields item={it} depts={depts} />
                </ActionForm>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <SplitTag p={it} />
                  {it.department && <span className="rounded bg-canvas px-1.5 py-px text-[10px] font-semibold text-ink">Filled from {it.department.name}&apos;s income</span>}
                  <span className="text-muted">{!it.isActive && "Switched off · "}{it._count.entries ? `used in ${it._count.entries} ${it._count.entries === 1 ? "week" : "weeks"}` : "not used yet"}</span>
                  <span className="ml-auto flex gap-1">
                    <form action={moveOfferingItem}><input type="hidden" name="id" value={it.id} /><input type="hidden" name="dir" value="up" />
                      <button disabled={i === 0} className="btn-ghost !px-2 !py-1 disabled:opacity-30" aria-label="Move up"><ArrowUp size={14} /></button></form>
                    <form action={moveOfferingItem}><input type="hidden" name="id" value={it.id} /><input type="hidden" name="dir" value="down" />
                      <button disabled={i === items.length - 1} className="btn-ghost !px-2 !py-1 disabled:opacity-30" aria-label="Move down"><ArrowDown size={14} /></button></form>
                    <form action={toggleOfferingItem}><input type="hidden" name="id" value={it.id} />
                      <SubmitButton className="btn-ghost !px-2 !py-1"><Power size={14} /> {it.isActive ? "Switch off" : "Switch on"}</SubmitButton></form>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="card h-fit p-5">
          <h2 className="mb-1 font-bold">Add an item</h2>
          <p className="mb-4 text-sm text-muted">e.g. a new special offering. Its percentages must add up to 100.</p>
          <ActionForm action={saveOfferingItem} className="grid gap-2" submit="Add item">
            <Fields depts={depts} />
          </ActionForm>
        </section>
      </div>
    </>
  );
}
