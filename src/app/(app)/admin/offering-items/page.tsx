import { ArrowUp, ArrowDown, Power, Pencil, CalendarCheck, Sparkles, PowerOff, Building2, UserRound, Plus } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { SHARE_COLOR, SHARE_LABEL } from "@/components/offerings/SplitTag";
import { SearchSelect } from "@/components/SearchSelect";
import { moveOfferingItem, saveOfferingItem, toggleOfferingItem } from "../actions";

export const metadata = { title: "Offering items" };

type Dept = { id: string; name: string };
type Item = { id: string; name: string; kind: string; localPct: number; conferencePct: number; districtPct: number; departmentId: string | null };
type Row = Item & { isActive: boolean; department: { name: string } | null; _count: { entries: number } };

const SHARES = [
  ["localPct", "local"],
  ["conferencePct", "conference"],
  ["districtPct", "district"],
] as const;

const cap = "mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted";

/** The fields of one offering item, each with its label. The surrounding form decides the layout. */
function Fields({ item, depts }: { item?: Item; depts: Dept[] }) {
  return (
    <>
      {item && <input type="hidden" name="id" value={item.id} />}
      <label className="block">
        <span className={`${cap} req`}>Name</span>
        <input name="name" defaultValue={item?.name} required className="input !py-2 font-semibold" placeholder="e.g. Camp Meeting offering" />
      </label>
      <label className="block">
        <span className={cap}>Collected</span>
        <select name="kind" defaultValue={item?.kind ?? "OCCASIONAL"} className="input !py-2">
          <option value="REGULAR">Every week</option>
          <option value="OCCASIONAL">When there is one</option>
        </select>
      </label>
      <fieldset className="min-w-0">
        <legend className={cap}>Shared out (must add up to 100%)</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {SHARES.map(([n, k]) => (
            <label key={n} className="min-w-0">
              <span className="mb-0.5 flex items-center gap-1 truncate text-[10px] font-bold uppercase tracking-wide text-muted">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: SHARE_COLOR[k] }} />
                {SHARE_LABEL[k]}
              </span>
              <span className="relative block">
                <input name={n} type="number" min={0} max={100} step="0.01" defaultValue={item ? item[n] : n === "localPct" ? 100 : 0} aria-label={`${SHARE_LABEL[k]} %`}
                  className="input !py-2 !pl-2 !pr-6 text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
                <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted">%</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className={cap}>Recorded by department</span>
        <SearchSelect name="departmentId" defaultValue={item?.departmentId ?? ""} className="input !py-2">
          <option value="">— Entered by the treasurer —</option>
          {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </SearchSelect>
      </label>
      {item && (
        <label className="flex items-start gap-2 rounded-lg bg-canvas px-3 py-2 text-xs text-muted sm:col-span-2">
          <input type="checkbox" name="applyToPast" className="mt-0.5 h-4 w-4 accent-brand-600" />
          <span><b className="text-ink">Also update weeks already entered</b> with these percentages. Leave unticked to change only weeks entered from now on.</span>
        </label>
      )}
    </>
  );
}

/** A coloured bar showing how the item is shared, with the figures underneath */
function ShareBar({ p }: { p: Item }) {
  const parts = SHARES.map(([n, k]) => ({ k, v: p[n] })).filter((x) => x.v > 0);
  const one = parts.length === 1 ? parts[0] : null;
  return (
    <div className="w-full sm:w-64">
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-line">
        {parts.map((x) => <span key={x.k} style={{ width: `${x.v}%`, background: SHARE_COLOR[x.k] }} />)}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-2 text-[11px] font-semibold tabular-nums">
        {one ? (
          <span style={{ color: SHARE_COLOR[one.k] }}>All {SHARE_LABEL[one.k]}</span>
        ) : parts.map((x) => (
          <span key={x.k} className="inline-flex items-center gap-1 text-ink">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: SHARE_COLOR[x.k] }} />
            {x.k === "conference" ? "Conf." : SHARE_LABEL[x.k]} {x.v}%
          </span>
        ))}
      </div>
    </div>
  );
}

function ItemRow({ it, first, last, depts }: { it: Row; first: boolean; last: boolean; depts: Dept[] }) {
  const used = it._count.entries;
  return (
    <li className={it.isActive ? "" : "opacity-75"}>
      <details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-canvas/60 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1 basis-48">
            <p className="truncate font-semibold">{it.name}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
              {it.department ? (
                <span className="inline-flex items-center gap-1 text-ink"><Building2 size={12} /> From {it.department.name}&apos;s income</span>
              ) : (
                <span className="inline-flex items-center gap-1"><UserRound size={12} /> Entered by the treasurer</span>
              )}
              <span aria-hidden>·</span>
              <span>{used ? `used in ${used} ${used === 1 ? "week" : "weeks"}` : "not used yet"}</span>
            </p>
          </div>
          <ShareBar p={it} />
          <span className="btn-ghost !px-2.5 !py-1.5 text-xs group-open:bg-brand-50 group-open:text-brand-700">
            <Pencil size={13} /> <span className="group-open:hidden">Edit</span><span className="hidden group-open:inline">Close</span>
          </span>
        </summary>
        <div className="border-t border-line bg-canvas/40 px-4 pb-4 pt-3">
          <ActionForm action={saveOfferingItem} className="grid gap-3 sm:grid-cols-2" submit="Save changes" submitClass="btn-primary sm:col-span-2 sm:justify-self-start">
            <Fields item={it} depts={depts} />
          </ActionForm>
          <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-line pt-3 text-xs">
            <span className="mr-1 text-muted">Order</span>
            <form action={moveOfferingItem}><input type="hidden" name="id" value={it.id} /><input type="hidden" name="dir" value="up" />
              <button disabled={first} className="btn-ghost !px-2 !py-1 disabled:opacity-30" aria-label="Move up"><ArrowUp size={14} /> Up</button></form>
            <form action={moveOfferingItem}><input type="hidden" name="id" value={it.id} /><input type="hidden" name="dir" value="down" />
              <button disabled={last} className="btn-ghost !px-2 !py-1 disabled:opacity-30" aria-label="Move down"><ArrowDown size={14} /> Down</button></form>
            <form action={toggleOfferingItem} className="ml-auto"><input type="hidden" name="id" value={it.id} />
              <SubmitButton className={`btn-ghost !px-2 !py-1 ${it.isActive ? "text-red-600" : "text-emerald-700"}`} confirm={it.isActive ? "Switch off this item? It won't be offered for new weeks." : "Switch this item back on?"}>
                <Power size={14} /> {it.isActive ? "Switch off" : "Switch on"}
              </SubmitButton></form>
          </div>
        </div>
      </details>
    </li>
  );
}

function Group({ title, note, icon, color, items, depts }: { title: string; note: string; icon: React.ReactNode; color: string; items: Row[]; depts: Dept[] }) {
  if (!items.length) return null;
  return (
    <section className="card overflow-hidden">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3" style={{ background: `linear-gradient(90deg, ${color}14, transparent)` }}>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: color }}>{icon}</span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold leading-tight">{title}</h2>
          <p className="text-xs text-muted">{note}</p>
        </div>
        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold tabular-nums shadow-sm" style={{ color }}>{items.length}</span>
      </header>
      <ul className="divide-y divide-line">
        {items.map((it, i) => <ItemRow key={it.id} it={it} first={i === 0} last={i === items.length - 1} depts={depts} />)}
      </ul>
    </section>
  );
}

export default async function OfferingItems() {
  await requireAdmin();
  const [items, depts] = await Promise.all([
    db.offeringItem.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { entries: true } }, department: { select: { name: true } } } }),
    db.department.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const weekly = items.filter((i) => i.isActive && i.kind === "REGULAR");
  const occasional = items.filter((i) => i.isActive && i.kind !== "REGULAR");
  const off = items.filter((i) => !i.isActive);
  return (
    <>
      <PageHeader title="Offering items" subtitle="What's collected each week and how each is shared between Local, Conference and District" />
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        {(["local", "conference", "district"] as const).map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: SHARE_COLOR[k] }} />{SHARE_LABEL[k]}</span>
        ))}
        <span>· Click an item to edit it</span>
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Group title="Every week" note="Always on the weekly sheet" icon={<CalendarCheck size={16} />} color="#2f6db5" items={weekly} depts={depts} />
          <Group title="When there is one" note="Added to a week when collected" icon={<Sparkles size={16} />} color="#7a5cc2" items={occasional} depts={depts} />
          <Group title="Switched off" note="Kept for past weeks, not offered for new ones" icon={<PowerOff size={16} />} color="#6b7280" items={off} depts={depts} />
        </div>
        <section className="card overflow-hidden xl:sticky xl:top-4">
          <header className="flex items-center gap-3 px-5 pb-1 pt-5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white"><Plus size={16} /></span>
            <div>
              <h2 className="font-bold leading-tight">Add an item</h2>
              <p className="text-xs text-muted">e.g. a new special offering</p>
            </div>
          </header>
          <div className="p-5 pt-3">
            <ActionForm action={saveOfferingItem} className="space-y-3.5" submit="Add item" submitClass="btn-primary w-full" confirm="Add this offering item?">
              <Fields depts={depts} />
            </ActionForm>
          </div>
        </section>
      </div>
    </>
  );
}
