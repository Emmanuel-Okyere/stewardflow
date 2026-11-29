import { Check, X, Undo2, Clock, Minus, Send } from "lucide-react";
import { date } from "@/lib/format";

export type FlowStep = {
  id: string;
  name: string;
  status: string;
  actionLabel: string;
  actedBy?: string | null;
  actedAt?: Date | null;
  candidates: string[];
  note?: string | null;
};

const dot: Record<string, string> = {
  APPROVED: "bg-[#2a9d8f] text-white",
  REJECTED: "bg-rose-500 text-white",
  RETURNED: "bg-sky-500 text-white",
  PENDING: "bg-amber-400 text-white ring-4 ring-amber-100 animate-pulse",
  SKIPPED: "bg-slate-200 text-slate-500",
  WAITING: "bg-white text-slate-400 border-2 border-slate-200",
};
const icon: Record<string, React.ReactNode> = {
  APPROVED: <Check size={15} strokeWidth={3} />,
  REJECTED: <X size={15} strokeWidth={3} />,
  RETURNED: <Undo2 size={14} strokeWidth={3} />,
  PENDING: <Clock size={14} strokeWidth={3} />,
  SKIPPED: <Minus size={14} strokeWidth={3} />,
};

/** Workflow progress: horizontal on desktop, vertical on mobile */
export function FlowTracker({ requester, submittedAt, steps }: { requester: string; submittedAt: Date | null; steps: FlowStep[] }) {
  const all: FlowStep[] = [
    {
      id: "submit",
      name: "Submitted",
      status: submittedAt ? "APPROVED" : "WAITING",
      actionLabel: "",
      actedBy: requester,
      actedAt: submittedAt,
      candidates: [],
    },
    ...steps,
  ];
  return (
    <ol className="flex flex-col gap-0 md:flex-row md:items-start">
      {all.map((s, i) => {
        const last = i === all.length - 1;
        const done = ["APPROVED", "SKIPPED"].includes(s.status);
        return (
          <li key={s.id} className="relative flex gap-3 pb-6 md:flex-1 md:flex-col md:items-center md:pb-0 md:text-center">
            {!last && (
              <span
                className={`absolute left-[15px] top-8 h-[calc(100%-2rem)] w-0.5 md:left-[calc(50%+18px)] md:top-[15px] md:h-0.5 md:w-[calc(100%-36px)] ${
                  done ? "bg-[#9ed3c9]" : "bg-slate-200"
                }`}
              />
            )}
            <span className={`relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full ${dot[s.status] ?? dot.WAITING}`}>
              {i === 0 && s.status === "APPROVED" ? <Send size={13} strokeWidth={3} /> : (icon[s.status] ?? <span className="text-xs font-bold">{i}</span>)}
            </span>
            <div className="min-w-0 md:mt-2 md:px-2">
              <p className="text-sm font-bold text-ink">{s.name}</p>
              <p className="text-xs text-muted">
                {s.status === "PENDING"
                  ? `Waiting on ${s.candidates.length > 2 ? `${s.candidates.slice(0, 2).join(", ")} +${s.candidates.length - 2}` : s.candidates.join(", ") || "—"}`
                  : s.status === "SKIPPED"
                    ? "Not required"
                    : s.actedBy && s.actedAt
                      ? `${s.actedBy} · ${date(s.actedAt)}`
                      : "Upcoming"}
              </p>
              {s.note && s.status !== "WAITING" && <p className="mt-0.5 text-[11px] italic text-muted/80">{s.note}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
