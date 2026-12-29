"use client";
import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { StickyForm } from "@/components/StickyForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Avatar, Flash } from "@/components/ui";
import { saveTwoStep } from "./actions";

type Person = { id: string; name: string; on: boolean; ready: boolean; roles: string[] };

export function TwoStepList({ people, forNew }: { people: Person[]; forNew: boolean }) {
  const [state, action] = useActionState(saveTwoStep, null);
  const [on, setOn] = useState(() => new Set(people.filter((p) => p.on).map((p) => p.id)));
  // after a save, start from what is stored now (someone may have set theirs up meanwhile)
  useEffect(() => setOn(new Set(people.filter((p) => p.on).map((p) => p.id))), [people]);
  const [q, setQ] = useState("");
  const roles = useMemo(() => [...new Set(people.flatMap((p) => p.roles))].sort(), [people]);
  const shown = people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const set = (ids: string[], value: boolean) => setOn((s) => { const n = new Set(s); ids.forEach((i) => (value ? n.add(i) : n.delete(i))); return n; });
  /** a group button switches everyone in it on, or off when they are all on already */
  const group = (label: string, list: Person[]) => {
    const ids = list.map((p) => p.id);
    const all = ids.length > 0 && ids.every((i) => on.has(i));
    return (
      <button key={label} type="button" aria-pressed={all} onClick={() => set(ids, !all)}
        className={`rounded-full border px-3 py-1.5 text-sm font-medium ${all ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white hover:border-brand-500"}`}>
        {label} <span className={all ? "text-white/75" : "text-muted"}>{ids.length}</span>
      </button>
    );
  };
  const changes = people.filter((p) => p.on !== on.has(p.id)).length;
  const off = people.filter((p) => p.on && !on.has(p.id)).length;

  return (
    <StickyForm action={action} className="card max-w-3xl">
      {people.filter((p) => p.on).map((p) => <input key={p.id} type="hidden" name="was" value={p.id} />)}
      {[...on].map((id) => <input key={id} type="hidden" name="on" value={id} />)}
      <div className="space-y-4 border-b border-line p-5">
        <Flash error={state?.error} ok={state?.ok} />
        <div className="flex flex-wrap gap-2">
          {group("Everyone", people)}
          {roles.map((r) => group(r, people.filter((p) => p.roles.includes(r))))}
        </div>
        <label className="flex items-center gap-2.5 text-sm font-medium">
          <input type="checkbox" name="twoStepNew" defaultChecked={forNew} className="h-4 w-4 accent-brand-600" /> Turn on for new members too
        </label>
        <label className="relative block">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder="Find a member" aria-label="Find a member" className="input !pl-9" />
        </label>
      </div>
      <ul className="divide-y divide-line">
        {shown.map((p) => (
          <li key={p.id} className="flex items-center gap-3 px-5 py-3">
            <Avatar name={p.name} size={36} />
            <div className="min-w-0 flex-1">
              <Link href={`/admin/members/${p.id}`} className="block truncate font-semibold hover:underline">{p.name}</Link>
              {p.roles.length > 0 && <p className="truncate text-xs text-muted">{p.roles.join(", ")}</p>}
            </div>
            {p.on && on.has(p.id) && (
              <span className={`chip shrink-0 ${p.ready ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{p.ready ? "Set up" : "Not set up yet"}</span>
            )}
            <button type="button" role="switch" aria-checked={on.has(p.id)} aria-label={`Two-step sign-in for ${p.name}`} onClick={() => set([p.id], !on.has(p.id))}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${on.has(p.id) ? "bg-brand-600" : "bg-slate-300"}`}>
              <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on.has(p.id) ? "translate-x-5" : ""}`} />
            </button>
          </li>
        ))}
        {!shown.length && <li className="p-8 text-center text-sm text-muted">No members match</li>}
      </ul>
      <div className="sticky bottom-0 flex items-center justify-between gap-3 rounded-b-2xl border-t border-line bg-white p-4">
        <p className="text-sm text-muted"><b className="text-ink">{on.size}</b> of {people.length} on{changes > 0 && ` · ${changes} changed`}</p>
        <SubmitButton confirm={off ? `Save these changes? Two-step sign-in will be switched off for ${off === 1 ? "1 member" : `${off} members`}.` : "Save these changes?"}>Save</SubmitButton>
      </div>
    </StickyForm>
  );
}
