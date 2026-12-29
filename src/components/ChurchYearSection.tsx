"use client";
import { useState } from "react";
import { UserPlus, X, ArrowRight } from "lucide-react";
import { PersonPicker, type Person } from "./PersonPicker";

import { SearchSelect } from "@/components/SearchSelect";
const POSITIONS: [string, string][] = [
  ["HEAD", "Head / Leader"], ["ASSISTANT", "Assistant"], ["SECRETARY", "Secretary"], ["TREASURER", "Dept. Treasurer"], ["MEMBER", "Member"],
];

type Member = { id: string; name: string; position: string; leaves?: string | null };
type Incoming = { id: string; name: string; position: string; from: string };
type Dept = { id: string; name: string; code: string; color: string; elderId: string | null; elderFrom?: string | null; members: Member[]; incoming?: Incoming[] };

let seq = 0;
const nextKey = () => `n${++seq}`;

/**
 * One department on the Church year page: keep/move/end each person, replace anyone whose term
 * ends, add new people, and pick the Elder in Charge. Everything is applied when the page is saved.
 */
export function ChurchYearSection({
  dept, others, people, elderLabel,
}: { dept: Dept; others: { id: string; name: string }[]; people: Person[]; elderLabel: string }) {
  const [actions, setActions] = useState<Record<string, string>>(() => Object.fromEntries(dept.members.filter((m) => m.leaves).map((m) => [m.id, "end"])));
  const [cancelled, setCancelled] = useState<string[]>([]);
  const [adds, setAdds] = useState<{ key: string; position: string; replaces?: string }[]>([]);
  const memberIds = new Set(dept.members.map((m) => m.id));
  const candidates = people.filter((p) => !memberIds.has(p.id));

  const setAction = (m: Member, v: string) => {
    setActions((a) => ({ ...a, [m.id]: v }));
    // ending someone's term offers an empty replacement row in the same position
    setAdds((rows) => {
      const without = rows.filter((r) => r.replaces !== m.id);
      return v === "end" ? [...without, { key: nextKey(), position: m.position, replaces: m.id }] : without;
    });
  };

  return (
    <section className="card" style={{ boxShadow: `inset 4px 0 0 ${dept.color}` }}>
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3.5">
        <h2 className="flex-1 font-bold">{dept.name}</h2>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted">{elderLabel}{dept.elderFrom ? ` from ${dept.elderFrom}` : ""}</span>
          <SearchSelect name={`elder_${dept.id}`} defaultValue={dept.elderId ?? ""} className="input !w-auto !py-1.5">
            <option value="">— Not set —</option>
            {people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </SearchSelect>
        </label>
      </div>

      <ul className="divide-y divide-line">
        {dept.members.map((m) => {
          const act = actions[m.id] ?? "keep";
          const replacement = adds.find((a) => a.replaces === m.id);
          return (
            <li key={m.id} className={act === "end" ? "bg-rose-50/40" : ""}>
              <div className="grid gap-2 px-5 py-3 sm:grid-cols-[1fr_180px_220px] sm:items-center">
                <span className={`font-semibold ${act === "end" ? "text-muted line-through decoration-rose-400" : ""}`}>{m.name}{m.leaves && act === "end" && <span className="ml-2 inline-block text-xs font-medium text-muted">until {m.leaves}</span>}</span>
                <select name={`pos_${m.id}`} defaultValue={m.position} className="input !py-1.5">
                  {POSITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <SearchSelect name={`act_${m.id}`} value={act} onChange={(v) => setAction(m, v)} className="!py-1.5">
                  <option value="keep">Keep in {dept.code}</option>
                  <option value="end">End term</option>
                  <optgroup label="Move to">
                    {others.map((x) => <option key={x.id} value={`move:${x.id}`}>{x.name}</option>)}
                  </optgroup>
                </SearchSelect>
              </div>
              {replacement && (
                <div className="grid gap-2 px-5 pb-3 sm:grid-cols-[auto_1fr_180px] sm:items-center">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                    <ArrowRight size={14} /> Replace with
                  </span>
                  <PersonPicker name={`add_${dept.id}_${replacement.key}_user`} people={candidates} placeholder="Choose who takes over (optional)" compact />
                  <select
                    name={`add_${dept.id}_${replacement.key}_pos`}
                    value={replacement.position}
                    onChange={(e) => setAdds((rows) => rows.map((r) => (r.key === replacement.key ? { ...r, position: e.target.value } : r)))}
                    className="input !py-1.5"
                  >
                    {POSITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
              )}
            </li>
          );
        })}
        {dept.members.length === 0 && <li className="px-5 py-4 text-sm text-muted">No members yet.</li>}

        {(dept.incoming ?? []).map((m) => {
          const off = cancelled.includes(m.id);
          return (
            <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-emerald-50/40 px-5 py-3">
              {off && <input type="hidden" name="cancelIncoming" value={m.id} />}
              <span className={`font-semibold ${off ? "text-muted line-through" : ""}`}>{m.name}</span>
              <span className="text-sm text-muted">{m.position}</span>
              <span className="chip bg-emerald-50 text-emerald-700">Starts {m.from}</span>
              <button type="button" onClick={() => setCancelled((c) => (off ? c.filter((x) => x !== m.id) : [...c, m.id]))} className="ml-auto text-sm font-semibold text-brand-600 hover:underline">{off ? "Undo" : "Remove"}</button>
            </li>
          );
        })}
        {adds.filter((a) => !a.replaces).map((a) => (
          <li key={a.key} className="grid gap-2 bg-emerald-50/40 px-5 py-3 sm:grid-cols-[1fr_180px_40px] sm:items-center">
            <PersonPicker name={`add_${dept.id}_${a.key}_user`} people={candidates} placeholder="Choose a person" compact />
            <select
              name={`add_${dept.id}_${a.key}_pos`}
              value={a.position}
              onChange={(e) => setAdds((rows) => rows.map((r) => (r.key === a.key ? { ...r, position: e.target.value } : r)))}
              className="input !py-1.5"
            >
              {POSITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <button type="button" onClick={() => setAdds((rows) => rows.filter((r) => r.key !== a.key))} className="grid h-9 place-items-center rounded-lg text-muted hover:bg-rose-50 hover:text-rose-600" aria-label="Remove row">
              <X size={16} />
            </button>
          </li>
        ))}
      </ul>

      <div className="border-t border-line px-5 py-2.5">
        <button
          type="button"
          onClick={() => setAdds((rows) => [...rows, { key: nextKey(), position: dept.members.length ? "MEMBER" : "HEAD" }])}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-brand-600 hover:bg-brand-50"
        >
          <UserPlus size={16} /> Add person
        </button>
      </div>
    </section>
  );
}
