import Link from "next/link";
import { CalendarDays, PiggyBank } from "lucide-react";

/** Weekly offerings | Deposits, keeping the month you're looking at */
export function OfferingTabs({ active, month }: { active: "offerings" | "deposits"; month: string }) {
  const tabs = [
    { key: "offerings", label: "Weekly offerings", href: `/offerings?month=${month}`, Icon: CalendarDays },
    { key: "deposits", label: "Deposits", href: `/offerings/deposits?month=${month}`, Icon: PiggyBank },
  ] as const;
  return (
    <nav className="mb-5 flex gap-1 border-b border-line">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 pb-2.5 text-sm font-semibold ${active === t.key ? "border-brand-600 text-brand-700" : "border-transparent text-muted hover:text-ink"}`}
        >
          <t.Icon size={15} /> {t.label}
        </Link>
      ))}
    </nav>
  );
}
