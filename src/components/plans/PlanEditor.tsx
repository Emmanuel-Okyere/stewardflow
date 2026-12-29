"use client";
import { StickyForm } from "@/components/StickyForm";
import { useActionState, useMemo, useState } from "react";
import { CalendarDays, Plus, Trash2, Send, Save, Wallet, MessageCircleQuestion } from "lucide-react";
import { savePlan } from "@/app/(app)/plans/actions";
import { Flash } from "../ui";
import { SubmitButton } from "../SubmitButton";

type Review = { decision: string; note: string | null };
type Prog = { review?: Review; key: string; title: string; objective: string; plannedDate: string; venue: string; audience: string };
type Line = { review?: Review; key: string; programmeKey: string; description: string; category: string; requested: string };

const CATEGORIES: [string, string][] = [
  ["PROGRAMME", "Programme"], ["EQUIPMENT", "Equipment"], ["WELFARE", "Welfare"],
  ["TRAINING", "Training"], ["ADMIN", "Administration"], ["OTHER", "Other"],
];
/** What the committee said about an item, shown while the department updates it */
function ReviewNote({ review }: { review?: Review }) {
  if (review?.decision === "QUERY")
    return <p className="flex gap-2 rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900 ring-1 ring-sky-200"><MessageCircleQuestion size={16} className="mt-0.5 shrink-0" /> <span className="min-w-0 break-words">{review.note}</span></p>;
  if (review && ["APPROVED", "REDUCED", "REJECTED", "RECOMMENDED", "RESCHEDULED", "NOT_RECOMMENDED"].includes(review.decision))
    return <p className="text-xs font-semibold text-emerald-700">Already reviewed. Changing it sends it back for review.</p>;
  return null;
}

/** Commas are fine in an amount */
const num = (v: string) => Number(v.replace(/[,\s]/g, "")) || 0;
const newKey = () => Math.random().toString(36).slice(2, 9);

export function PlanEditor({
  planId, currency, initial, periodStart, periodEnd, parts = ["BUDGET", "PROGRAMME"], returned = false,
}: {
  /** what can be changed now: after a return, only what the committee sent back */
  parts?: string[];
  returned?: boolean;
  planId: string;
  currency: string;
  periodStart: string;
  periodEnd: string;
  initial: { objectives: string; programmes: Prog[]; budget: Line[] };
}) {
  const [state, action] = useActionState(savePlan, null);
  const [objectives, setObjectives] = useState(initial.objectives);
  const [progs, setProgs] = useState<Prog[]>(initial.programmes);
  const [lines, setLines] = useState<Line[]>(initial.budget);
  const fmt = (n: number) => new Intl.NumberFormat("en-GH", { style: "currency", currency }).format(n);
  const total = useMemo(() => lines.reduce((s, l) => s + num(l.requested), 0), [lines]);
  const progCost = (key: string) => lines.filter((l) => l.programmeKey === key).reduce((s, l) => s + num(l.requested), 0);
  const editProgs = parts.includes("PROGRAMME"), editBudget = parts.includes("BUDGET");
  const queries = [...(editProgs ? progs : []), ...(editBudget ? lines : [])].filter((x) => x.review?.decision === "QUERY").length;

  const addProg = () => setProgs((p) => [...p, { key: newKey(), title: "", objective: "", plannedDate: "", venue: "", audience: "" }]);
  const setProg = (k: string, f: keyof Prog, v: string) => setProgs((p) => p.map((x) => (x.key === k ? { ...x, [f]: v } : x)));
  const removeProg = (k: string) => {
    setProgs((p) => p.filter((x) => x.key !== k));
    setLines((l) => l.map((x) => (x.programmeKey === k ? { ...x, programmeKey: "" } : x)));
  };
  const addLine = (programmeKey = "") =>
    setLines((l) => [...l, { key: newKey(), programmeKey, description: "", category: programmeKey ? "PROGRAMME" : "OTHER", requested: "" }]);
  const setLine = (k: string, f: keyof Line, v: string) => setLines((l) => l.map((x) => (x.key === k ? { ...x, [f]: v } : x)));

  return (
    <StickyForm action={action} className="grid gap-6 xl:grid-cols-[1fr_300px]">
      <input type="hidden" name="planId" value={planId} />
      <input type="hidden" name="programmes" value={JSON.stringify(progs)} />
      <input type="hidden" name="budget" value={JSON.stringify(lines)} />
      <div className="min-w-0 space-y-6">
        <Flash error={state?.error} ok={state?.ok} />

        <section className="card p-5">
          <label className="label">Objectives for the year</label>
          <textarea name="objectives" rows={3} value={objectives} onChange={(e) => setObjectives(e.target.value)} className="input" placeholder="One per line" />
        </section>

        {editProgs && <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <h2 className="flex items-center gap-2 font-bold"><CalendarDays size={17} /> Programmes</h2>
            <button type="button" onClick={addProg} className="btn-ghost !py-1.5"><Plus size={16} /> Add programme</button>
          </div>
          {progs.length === 0 && <p className="px-5 py-8 text-center text-sm text-muted">No programmes yet. Add the events and activities you plan to hold.</p>}
          <ul className="divide-y divide-line">
            {progs.map((p, i) => (
              <li key={p.key} className="space-y-3 p-4 sm:p-5">
                <ReviewNote review={p.review} />
                <div className="flex items-start gap-3">
                  <span className="mt-7 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">{i + 1}</span>
                  <div className="grid flex-1 gap-3 sm:grid-cols-[1fr_170px]">
                    <label><span className="label">Programme</span><input className="input font-semibold" required placeholder="e.g. Youth Week of Prayer" value={p.title} onChange={(e) => setProg(p.key, "title", e.target.value)} /></label>
                    <label><span className="label">Date</span><input className="input" type="date" required min={periodStart} max={periodEnd} value={p.plannedDate} onChange={(e) => setProg(p.key, "plannedDate", e.target.value)} /></label>
                  </div>
                  <button type="button" onClick={() => removeProg(p.key)} className="mt-6 rounded-lg p-2 text-muted hover:bg-rose-50 hover:text-rose-600" aria-label="Remove programme"><Trash2 size={16} /></button>
                </div>
                <div className="grid gap-3 pl-9 sm:grid-cols-2">
                  <input className="input sm:col-span-2" placeholder="Objective (optional)" value={p.objective} onChange={(e) => setProg(p.key, "objective", e.target.value)} />
                  <input className="input" placeholder="Venue (optional)" value={p.venue} onChange={(e) => setProg(p.key, "venue", e.target.value)} />
                  <input className="input" placeholder="Who it's for (optional)" value={p.audience} onChange={(e) => setProg(p.key, "audience", e.target.value)} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pl-9 text-sm">
                  <span className="text-muted">Cost: <b className="text-ink">{fmt(progCost(p.key))}</b></span>
                  {editBudget && <button type="button" onClick={() => addLine(p.key)} className="text-sm font-semibold text-brand-600 hover:underline">+ Add a cost for this programme</button>}
                </div>
              </li>
            ))}
          </ul>
        </section>}

        {editBudget && <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <h2 className="flex items-center gap-2 font-bold"><Wallet size={17} /> Budget</h2>
            <button type="button" onClick={() => addLine()} className="btn-ghost !py-1.5"><Plus size={16} /> Add line</button>
          </div>
          {lines.length === 0 && <p className="px-5 py-8 text-center text-sm text-muted">No budget lines yet.</p>}
          <ul className="divide-y divide-line">
            {lines.map((l) => (
              <li key={l.key} className="grid items-end grid-cols-[1fr_40px] gap-2 p-4 sm:grid-cols-[1fr_180px_150px_130px_40px] sm:px-5">
                {l.review && l.review.decision !== "PENDING" && <div className="col-span-full"><ReviewNote review={l.review} /></div>}
                <label><span className="label">What is it for?</span><input className="input" required value={l.description} onChange={(e) => setLine(l.key, "description", e.target.value)} /></label>
                <button type="button" onClick={() => setLines((x) => x.filter((y) => y.key !== l.key))} className="grid h-[42px] place-items-center rounded-lg text-muted hover:bg-rose-50 hover:text-rose-600 sm:order-last" aria-label="Remove line"><Trash2 size={16} /></button>
                <select className="input col-span-2 sm:col-span-1" value={l.programmeKey} onChange={(e) => setLine(l.key, "programmeKey", e.target.value)}>
                  <option value="">General (no programme)</option>
                  {progs.map((p, i) => <option key={p.key} value={p.key}>{p.title || `Programme ${i + 1}`}</option>)}
                </select>
                <select className="input" value={l.category} onChange={(e) => setLine(l.key, "category", e.target.value)}>
                  {CATEGORIES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
                <label><span className="label">Amount</span><input className="input text-right font-semibold" required inputMode="decimal" placeholder="0.00" value={l.requested} onChange={(e) => setLine(l.key, "requested", e.target.value)} /></label>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between bg-brand-50/60 px-5 py-3.5">
            <span className="text-sm font-semibold text-muted">Total requested</span>
            <span className="text-lg font-extrabold tabular-nums">{fmt(total)}</span>
          </div>
        </section>}
      </div>

      <aside className="space-y-3 xl:sticky xl:top-6 xl:self-start">
        <div className="card p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-muted">Summary</p>
          <p className="mt-2 text-2xl font-extrabold tabular-nums">{fmt(total)}</p>
          <p className="text-sm text-muted">{progs.length} programme{progs.length === 1 ? "" : "s"} · {lines.length} budget line{lines.length === 1 ? "" : "s"}</p>
          
        </div>
        {state?.error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 ring-1 ring-rose-200">{state.error}</p>}
        {returned && (
          <div className="card p-5">
            <label className="label" htmlFor="plan-reply">Reply to the committee (optional)</label>
            <textarea id="plan-reply" name="reply" rows={3} className="input" placeholder={queries ? "Answer any query you're not changing" : "What you changed"} />
          </div>
        )}
        <SubmitButton name="intent" value="submit" className="btn-primary w-full !py-3" confirm={returned ? `Submit the ${editProgs && editBudget ? "plan" : editBudget ? "budget" : "programmes"} again?` : "Send this plan to the Finance and Programmes Committees?"}><Send size={16} /> {returned ? "Submit again" : "Submit to the committees"}</SubmitButton>
        <SubmitButton name="intent" value="draft" className="btn-secondary w-full" noValidate confirm={returned ? "Save these changes without submitting?" : "Save this plan as a draft?"}><Save size={16} /> {returned ? "Save for now" : "Save draft"}</SubmitButton>
      </aside>
    </StickyForm>
  );
}
