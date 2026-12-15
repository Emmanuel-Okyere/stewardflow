"use client";
import { StickyForm } from "@/components/StickyForm";
import { useActionState, useState } from "react";
import { Check, Minus, X, CalendarClock, ThumbsUp, ThumbsDown, Undo2, CheckCircle2 } from "lucide-react";
import { completeReview, returnPlan, reviewBudgetLine, reviewProgramme } from "@/app/(app)/plans/actions";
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

/** Finance or Programmes Committee: send the whole plan back to the department */
export function ReturnPlan({ planId }: { planId: string }) {
  const [state, act] = useActionState(returnPlan, null);
  const [open, setOpen] = useState(false);
  if (state?.ok) return <Flash ok={state.ok} />;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-ghost w-full justify-center text-sm text-sky-700">
        <Undo2 size={15} /> Return the plan to the department
      </button>
    );
  return (
    <StickyForm action={act} className="space-y-2 rounded-xl bg-sky-50/60 p-3 ring-1 ring-sky-200">
      <Flash error={state?.error} />
      <input type="hidden" name="planId" value={planId} />
      <label className="label !text-sky-900">What needs to change?</label>
      <textarea name="comment" rows={3} required className="input" placeholder="e.g. Split the Youth Week budget by item" />
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="btn-ghost flex-1">Cancel</button>
        <SubmitButton className="btn-secondary flex-1" confirm="Return this plan to the department? Reviews done so far will be cleared."><Undo2 size={15} /> Return</SubmitButton>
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
  const [mode, setMode] = useState<string>(line.decision === "REDUCED" ? "REDUCED" : "");
  const opts: [string, string, typeof Check, string][] = [
    ["APPROVED", "Approve", Check, "has-[:checked]:bg-emerald-600 has-[:checked]:text-white"],
    ["REDUCED", "Reduce", Minus, "has-[:checked]:bg-amber-500 has-[:checked]:text-white"],
    ["REJECTED", "Decline", X, "has-[:checked]:bg-rose-600 has-[:checked]:text-white"],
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
                if (v !== "REDUCED") e.currentTarget.form?.requestSubmit();
              }}
            />
            <Icon size={13} strokeWidth={3} /> {l}
          </label>
        ))}
        {state?.error && <span className="text-xs font-medium text-rose-600">{state.error}</span>}
        {state?.ok && !state.error && <span className="text-xs text-emerald-600">Saved</span>}
      </div>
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
