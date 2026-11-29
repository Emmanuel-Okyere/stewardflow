import { CalendarClock } from "lucide-react";
import { PLAN_STATUS } from "@/lib/planning";

export function PlanStatus({ status }: { status: string }) {
  const s = PLAN_STATUS[status] ?? PLAN_STATUS.DRAFT!;
  return <span className={`chip ${s.cls}`}>{s.label}</span>;
}

const TONES = {
  green: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  red: "bg-rose-50 text-rose-700",
  slate: "bg-slate-100 text-slate-600",
} as const;

export function DueChip({ info }: { info: { label: string; tone: keyof typeof TONES } }) {
  return (
    <span className={`chip ${TONES[info.tone]}`}>
      <CalendarClock size={12} /> {info.label}
    </span>
  );
}
