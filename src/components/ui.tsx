import Link from "next/link";
import {
  Receipt, HandCoins, CalendarDays, Building2, FileText, Wallet, Wrench, Plane, GraduationCap, Heart,
  CheckCircle2, XCircle, Clock, Undo2, CircleDashed, Ban, type LucideIcon,
} from "lucide-react";
import { initials } from "@/lib/format";

export const TYPE_ICONS: Record<string, LucideIcon> = {
  Receipt, HandCoins, CalendarDays, Building2, FileText, Wallet, Wrench, Plane, GraduationCap, Heart,
};

export function TypeIcon({ name, color, size = "md" }: { name: string; color: string; size?: "sm" | "md" | "lg" }) {
  const Icon = TYPE_ICONS[name] ?? FileText;
  const box = size === "sm" ? "h-8 w-8 rounded-lg" : size === "lg" ? "h-12 w-12 rounded-2xl" : "h-10 w-10 rounded-xl";
  const ic = size === "sm" ? 16 : size === "lg" ? 24 : 20;
  return (
    <span className={`inline-grid shrink-0 place-items-center ${box}`} style={{ background: `${color}1a`, color }}>
      <Icon size={ic} strokeWidth={2.2} />
    </span>
  );
}

const STATUS: Record<string, { label: string; cls: string; Icon: LucideIcon }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-600", Icon: CircleDashed },
  PENDING: { label: "In review", cls: "bg-amber-50 text-amber-700 ring-1 ring-amber-200", Icon: Clock },
  APPROVED: { label: "Approved", cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200", Icon: CheckCircle2 },
  REJECTED: { label: "Declined", cls: "bg-rose-50 text-rose-700 ring-1 ring-rose-200", Icon: XCircle },
  RETURNED: { label: "Returned", cls: "bg-sky-50 text-sky-700 ring-1 ring-sky-200", Icon: Undo2 },
  CANCELLED: { label: "Cancelled", cls: "bg-slate-100 text-slate-500", Icon: Ban },
  SKIPPED: { label: "Skipped", cls: "bg-slate-100 text-slate-500", Icon: CircleDashed },
  WAITING: { label: "Waiting", cls: "bg-slate-100 text-slate-500", Icon: CircleDashed },
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const s = STATUS[status] ?? STATUS.DRAFT!;
  return (
    <span className={`chip ${s.cls}`}>
      <s.Icon size={13} strokeWidth={2.5} />
      {label ?? s.label}
    </span>
  );
}

const AV_COLORS = ["#1f4e8c", "#2a7a9b", "#2a9d8f", "#3d5a80", "#b5654a", "#b08a3e", "#4f8a8b", "#6a5d8a"];
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const c = AV_COLORS[[...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % AV_COLORS.length];
  return (
    <span
      className="inline-grid shrink-0 place-items-center rounded-full font-bold text-white"
      style={{ width: size, height: size, background: c, fontSize: size * 0.38 }}
      title={name}
    >
      {initials(name)}
    </span>
  );
}

export function PageHeader({
  title, subtitle, actions, back,
}: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-block text-sm font-medium text-brand-600 hover:underline">
            ← {back.label}
          </Link>
        )}
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Empty({ title, children, icon: Icon = FileText }: { title: string; children?: React.ReactNode; icon?: LucideIcon }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <span className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-600">
        <Icon size={26} />
      </span>
      <p className="font-bold text-ink">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Flash({ error, ok }: { error?: string | null; ok?: string | null }) {
  if (!error && !ok) return null;
  return (
    <div
      className={`mb-4 rounded-xl px-4 py-3 text-sm font-medium ${
        error ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200" : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
      }`}
    >
      {error || ok}
    </div>
  );
}

/** Coloured pill that tells request types apart at a glance */
export function TypeBadge({ name, color, icon }: { name: string; color: string; icon?: string }) {
  const Icon = icon ? TYPE_ICONS[icon] : undefined;
  return (
    <span
      className="inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold"
      style={{ background: `${color}14`, color, boxShadow: `inset 0 0 0 1px ${color}33` }}
    >
      {Icon ? <Icon size={13} strokeWidth={2.4} /> : <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />}
      <span className="truncate">{name}</span>
    </span>
  );
}
