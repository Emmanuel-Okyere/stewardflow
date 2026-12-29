"use client";
import { StickyForm } from "@/components/StickyForm";
import { useActionState, useEffect, useState } from "react";
import { Check, Minus, X, CalendarClock, ThumbsUp, ThumbsDown, Undo2, CheckCircle2, MessageCircleQuestion, SlidersHorizontal } from "lucide-react";
import { adjustBudget, completeReview, returnPlan, reviewBudgetLine, reviewProgramme } from "@/app/(app)/plans/actions";
import { Flash } from "../ui";
import { SubmitButton } from "../SubmitButton";

type Action = (s: { error?: string; ok?: string } | null, fd: FormData) => Promise<{ error?: string; ok?: string } | null>;

/** Report approver (Elder in Charge): approve or return with a comment */
export function ApproveOrReturn({
  idName, id, action, approveLabel = "Approve", note,
}: { idName: string; id: string; action: Action; approveLabel?: string; note?: string }) {
  const [state, act] = useActionState(action, null);
  if (state?.ok) return <Flash ok={state.ok} />;
  return (
    <StickyForm action={act} className="card overflow-hidden ring-2 ring-brand-500/30">
      <div className="brand-gradient px-5 py-3 text-white">
        <p className="text-[11px] font-bold uppercase tracking-wider text-white/75">Your action</p>
        <p className="font-bold">Elder in Charge approval</p>
      </div>
      <div className="space-y-3 p-5">
        <Flash error={state?.error} />
        <input type="hidden" name={idName} value={id} />
        {note && <p className="text-xs text-muted">{note}</p>}
        <textarea name="comment" rows={3} className="input" placeholder="Comment (required to return)" />
        <SubmitButton name="decision" value="APPROVE" className="btn-primary w-full !py-3" confirm={`${approveLabel}?`}><CheckCircle2 size={17} /> {approveLabel}</SubmitButton>
        <SubmitButton name="decision" value="RETURN" className="btn-secondary w-full" confirm="Return this for changes?"><Undo2 size={16} /> Return for changes</SubmitButton>
      </div>
    </StickyForm>
  );
}

/** A committee sends its part back with the queries marked on the items, a comment, or both */
export function ReturnPlan({ planId, kind, queries }: { planId: string; kind: "BUDGET" | "PROGRAMME"; queries: number }) {
  const [state, act] = useActionState(returnPlan, null);
  const [open, setOpen] = useState(false);
  if (state?.ok) return <Flash ok={state.ok} />;
  if (!open && !queries)
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-ghost w-full justify-center text-sm text-sky-700">
        <Undo2 size={15} /> Return to the department
      </button>
    );
  return (
    <StickyForm action={act} className="space-y-2 rounded-xl bg-sky-50/60 p-3 ring-1 ring-sky-200">
      <Flash error={state?.error} />
      <input type="hidden" name="planId" value={planId} />
      <input type="hidden" name="kind" value={kind} />
      {queries > 0 && <p className="text-sm font-semibold text-sky-900">{queries} {queries === 1 ? "query" : "queries"} to send</p>}
      <label className="label !text-sky-900">{queries ? "Anything else? (optional)" : "What needs to change?"}</label>
      <textarea name="comment" rows={queries ? 2 : 3} required={!queries} className="input" placeholder="e.g. Split the Youth Week budget by item" />
      <div className="flex gap-2">
        {!queries && <button type="button" onClick={() => setOpen(false)} className="btn-ghost flex-1">Cancel</button>}
        <SubmitButton className={`${queries ? "btn-primary" : "btn-secondary"} flex-1`} confirm={`Return the ${kind === "BUDGET" ? "budget" : "programmes"} to the department for changes?`}><Undo2 size={15} /> Return to the department</SubmitButton>
      </div>
    </StickyForm>
  );
}

/** Finance Committee: raise or lower a final budget during the year */
export function AdjustBudget({ planId, currency, taken, lines }: { planId: string; currency: string; taken: number; lines: { id: string; description: string; amount: number }[] }) {
  const [state, act] = useActionState(adjustBudget, null);
  const [open, setOpen] = useState(false);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState<string | null>(null);
  useEffect(() => { if (state?.ok) { setOpen(false); setVals({}); setExtra(null); } }, [state]);
  const num = (v: string) => Number(v.replace(/[,\s]/g, "")) || 0;
  const was = lines.reduce((a, l) => a + l.amount, 0);
  const now = lines.reduce((a, l) => a + (vals[l.id] === undefined || vals[l.id] === "" ? l.amount : num(vals[l.id]!)), 0) + num(extra ?? "");
  if (!open)
    return (
      <div className="space-y-2">
        <Flash ok={state?.ok} />
        <button type="button" onClick={() => setOpen(true)} className="btn-secondary w-full"><SlidersHorizontal size={16} /> Change this budget</button>
      </div>
    );
  return (
    <StickyForm action={act} className="space-y-3">
      <Flash error={state?.error} />
      <input type="hidden" name="planId" value={planId} />
      <ul className="space-y-2.5">
        {lines.map((l) => (
          <li key={l.id}>
            <label className="block">
              <span className="flex justify-between gap-2 text-sm"><span className="font-semibold">{l.description}</span><span className="shrink-0 tabular-nums text-muted">{fmtMoney(l.amount, currency)}</span></span>
              <input name={`line_${l.id}`} inputMode="decimal" value={vals[l.id] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [l.id]: e.target.value }))} className="input mt-1 text-right !py-1.5" placeholder="New amount" aria-label={`New amount for ${l.description}`} />
            </label>
          </li>
        ))}
      </ul>
      {extra === null ? (
        <button type="button" onClick={() => setExtra("")} className="text-sm font-semibold text-brand-600 hover:underline">+ Add a line</button>
      ) : (
        <div className="grid grid-cols-[1fr_110px] gap-2">
          <input name="newDescription" required className="input !py-1.5" placeholder="What for?" aria-label="New line" />
          <input name="newAmount" required inputMode="decimal" value={extra} onChange={(e) => setExtra(e.target.value)} className="input text-right !py-1.5" placeholder="0.00" aria-label="Amount for the new line" />
        </div>
      )}
      <dl className="space-y-1 rounded-xl bg-canvas p-3 text-sm">
        <div className="flex justify-between"><dt className="text-muted">Budget now</dt><dd className="tabular-nums">{fmtMoney(was, currency)}</dd></div>
        <div className="flex justify-between font-bold"><dt>New budget</dt><dd className="tabular-nums">{fmtMoney(now, currency)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">Already taken</dt><dd className="tabular-nums">{fmtMoney(taken, currency)}</dd></div>
        <div className={`flex justify-between ${now - taken < 0 ? "font-bold text-rose-700" : ""}`}><dt>{now - taken < 0 ? "Over by" : "Left to spend"}</dt><dd className="tabular-nums">{fmtMoney(Math.abs(now - taken), currency)}</dd></div>
      </dl>
      <div>
        <label className="label">Reason</label>
        <textarea name="reason" required rows={2} className="input" placeholder="e.g. Mid-year review" />
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="btn-ghost flex-1">Cancel</button>
        <SubmitButton className="btn-primary flex-1" confirm={`Change this budget from ${fmtMoney(was, currency)} to ${fmtMoney(now, currency)}? The department will be told.`}>Save budget</SubmitButton>
      </div>
    </StickyForm>
  );
}

const fmtMoney = (n: number, c: string) => new Intl.NumberFormat("en-GH", { style: "currency", currency: c }).format(n);

/** Finance Committee decision on one budget line */
export function BudgetLineReview({
  line, currency,
}: { line: { id: string; requested: number; decision: string; approvedAmount: number | null; decisionNote: string | null }; currency: string }) {
  const [state, act] = useActionState(reviewBudgetLine, null);
  const [mode, setMode] = useState<string>(line.decision);
  const opts: [string, string, typeof Check, string][] = [
    ["APPROVED", "Approve", Check, "has-[:checked]:bg-emerald-600 has-[:checked]:text-white"],
    ["REDUCED", "Reduce", Minus, "has-[:checked]:bg-amber-500 has-[:checked]:text-white"],
    ["REJECTED", "Decline", X, "has-[:checked]:bg-rose-600 has-[:checked]:text-white"],
    ["QUERY", "Ask", MessageCircleQuestion, "has-[:checked]:bg-sky-600 has-[:checked]:text-white"],
  ];
  return (
    <StickyForm action={act} className="mt-2 space-y-2">
      <input type="hidden" name="lineId" value={line.id} />
      <div className="flex flex-wrap items-center gap-1.5">
        {opts.map(([v, l, Icon, on]) => (
          <label key={v} className={`flex cursor-pointer items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-muted hover:bg-brand-50 ${on}`}>
            <input
              type="radio" name="decision" value={v} className="sr-only" defaultChecked={line.decision === v}
              onChange={(e) => {
                setMode(v);
                if (v === "APPROVED" || v === "REJECTED") e.currentTarget.form?.requestSubmit();
              }}
            />
            <Icon size={13} strokeWidth={3} /> {l}
          </label>
        ))}
        {state?.error && <span className="text-xs font-medium text-rose-600">{state.error}</span>}
        {state?.ok && !state.error && <span className="text-xs text-emerald-600">Saved</span>}
      </div>
      {mode === "QUERY" && (
        <div className="flex flex-wrap gap-2">
          <input name="note" required defaultValue={line.decisionNote ?? ""} className="input min-w-48 flex-1 !py-1.5" placeholder="What should the department explain or change?" aria-label="Your question" />
          <button className="btn-secondary !py-1.5 text-xs">Save</button>
        </div>
      )}
      {mode === "REDUCED" && (
        <div className="flex flex-wrap gap-2">
          <input name="approvedAmount" inputMode="decimal" defaultValue={line.approvedAmount ?? ""} className="input !w-36 !py-1.5" placeholder={`Below ${fmtMoney(line.requested, currency)}`} />
          <input name="note" defaultValue={line.decisionNote ?? ""} className="input !py-1.5 flex-1" placeholder="Reason (optional)" />
          <SubmitButton className="btn-secondary !py-1.5 text-xs" confirm="Save this change?">Save</SubmitButton>
        </div>
      )}
    </StickyForm>
  );
}

/** Programmes Committee recommendation on one programme */
export function ProgrammeReview({
  prog,
}: { prog: { id: string; decision: string; suggestedDate: string | null; decisionNote: string | null } }) {
  const [state, act] = useActionState(reviewProgramme, null);
  const [mode, setMode] = useState(prog.decision);
  const opts: [string, string, typeof Check, string][] = [
    ["RECOMMENDED", "Recommend", ThumbsUp, "has-[:checked]:bg-emerald-600 has-[:checked]:text-white"],
    ["RESCHEDULED", "Move date", CalendarClock, "has-[:checked]:bg-amber-500 has-[:checked]:text-white"],
    ["NOT_RECOMMENDED", "Not recommended", ThumbsDown, "has-[:checked]:bg-rose-600 has-[:checked]:text-white"],
    ["QUERY", "Ask", MessageCircleQuestion, "has-[:checked]:bg-sky-600 has-[:checked]:text-white"],
  ];
  return (
    <StickyForm action={act} className="mt-2 space-y-2">
      <input type="hidden" name="programmeId" value={prog.id} />
      <div className="flex flex-wrap items-center gap-1.5">
        {opts.map(([v, l, Icon, on]) => (
          <label key={v} className={`flex cursor-pointer items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-muted hover:bg-brand-50 ${on}`}>
            <input
              type="radio" name="decision" value={v} className="sr-only" defaultChecked={prog.decision === v}
              onChange={(e) => {
                setMode(v);
                if (v === "RECOMMENDED") e.currentTarget.form?.requestSubmit();
              }}
            />
            <Icon size={13} strokeWidth={2.6} /> {l}
          </label>
        ))}
        {state?.error && <span className="text-xs font-medium text-rose-600">{state.error}</span>}
        {state?.ok && !state.error && <span className="text-xs text-emerald-600">Saved</span>}
      </div>
      {mode === "QUERY" && (
        <div className="flex flex-wrap gap-2">
          <input name="note" required defaultValue={prog.decisionNote ?? ""} className="input min-w-48 flex-1 !py-1.5" placeholder="What should the department explain or change?" aria-label="Your question" />
          <button className="btn-secondary !py-1.5 text-xs">Save</button>
        </div>
      )}
      {(mode === "RESCHEDULED" || mode === "NOT_RECOMMENDED") && (
        <div className="flex flex-wrap gap-2">
          {mode === "RESCHEDULED" && <input name="suggestedDate" type="date" defaultValue={prog.suggestedDate ?? ""} className="input !w-44 !py-1.5" required />}
          <input name="note" defaultValue={prog.decisionNote ?? ""} className="input !py-1.5 flex-1" placeholder={mode === "RESCHEDULED" ? "Why move it? (optional)" : "Reason"} />
          <SubmitButton className="btn-secondary !py-1.5 text-xs" confirm="Save this change?">Save</SubmitButton>
        </div>
      )}
    </StickyForm>
  );
}

export function CompleteReviewButton({ planId, kind, ready, label }: { planId: string; kind: "BUDGET" | "PROGRAMME"; ready: boolean; label: string }) {
  const [state, act] = useActionState(completeReview, null);
  return (
    <StickyForm action={act} className="space-y-2">
      <input type="hidden" name="planId" value={planId} />
      <input type="hidden" name="kind" value={kind} />
      <Flash error={state?.error} ok={state?.ok} />
      <SubmitButton className={`w-full ${ready ? "btn-primary" : "btn-secondary"}`} confirm={`${label}?`}>
        <CheckCircle2 size={16} /> {label}
      </SubmitButton>
    </StickyForm>
  );
}
