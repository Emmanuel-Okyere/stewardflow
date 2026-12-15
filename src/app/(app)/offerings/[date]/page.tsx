import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, CheckCircle2, LockOpen, Trash2, CalendarDays } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { db } from "@/lib/db";
import { date as fmtDate } from "@/lib/format";
import { canEnterOfferings, canViewOfferings, dayStart, departmentIncomeFor, isYmd, lastSabbath, todayYmd, ymd } from "@/lib/offerings";
import { PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { WeekForm } from "@/components/offerings/WeekForm";
import { deleteWeek, reopenWeek } from "../actions";

export const metadata = { title: "Offerings" };

const longDate = (d: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(dayStart(d));

export default async function OfferingWeekPage({ params, searchParams }: { params: Promise<{ date: string }>; searchParams: Promise<{ saved?: string }> }) {
  const user = await requireUser();
  if (!canViewOfferings(user)) redirect("/dashboard");
  const { date } = await params;
  if (!isYmd(date)) notFound();
  const { saved } = await searchParams;
  const org = await requireOrg();
  const canEdit = canEnterOfferings(user);

  const [week, items, fromDepartments] = await Promise.all([
    db.offeringWeek.findUnique({
      where: { date: dayStart(date) },
      include: { entries: true, preparedBy: { select: { name: true } }, confirmedBy: { select: { name: true } } },
    }),
    db.offeringItem.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    departmentIncomeFor(date),
  ]);
  if (!week && !canEdit) notFound();

  // show the split each figure was recorded under; switched-off items stay if used this week
  const used = new Map((week?.entries ?? []).map((e) => [e.itemId, e]));
  const list = items
    .filter((i) => i.isActive || used.has(i.id))
    .map((i) => {
      const e = used.get(i.id);
      return { id: i.id, name: i.name, kind: i.kind, ...(e ? { localPct: e.localPct, conferencePct: e.conferencePct, districtPct: e.districtPct } : { localPct: i.localPct, conferencePct: i.conferencePct, districtPct: i.districtPct }) };
    });
  const initial: Record<string, string> = Object.fromEntries((week?.entries ?? []).map((e) => [e.itemId, e.entered ?? String(e.amount)]));
  // a department's own income records fill its line, unless a figure was already saved (or the week is confirmed)
  const prefilled: string[] = [];
  if (!week?.confirmedAt)
    for (const [itemId, inc] of Object.entries(fromDepartments))
      if (inc.total > 0 && !(itemId in initial) && list.some((i) => i.id === itemId)) {
        initial[itemId] = String(inc.total);
        prefilled.push(itemId);
      }

  const step = (days: number) => { const d = dayStart(date); d.setUTCDate(d.getUTCDate() + days); return ymd(d); };
  const future = date > todayYmd();
  const locked = !!week?.confirmedAt || !canEdit || future;

  return (
    <>
      <PageHeader
        back={{ href: `/offerings?month=${date.slice(0, 7)}`, label: "Monthly sheet" }}
        title={longDate(date)}
        subtitle={
          week?.confirmedAt
            ? `Confirmed by ${week.confirmedBy?.name ?? "the treasury"} · ${fmtDate(week.confirmedAt, true)}`
            : week
              ? `Saved by ${week.preparedBy?.name ?? "the treasury"}, not yet confirmed`
              : "Not recorded yet"
        }
        actions={
          <div className="flex items-center gap-1">
            <Link href={`/offerings/${step(-7)}`} className="btn-secondary !px-2.5" aria-label="Previous week"><ChevronLeft size={17} /></Link>
            <Link href={`/offerings?month=${date.slice(0, 7)}`} className="btn-secondary"><CalendarDays size={16} /> Month</Link>
            {step(7) <= todayYmd()
              ? <Link href={`/offerings/${step(7)}`} className="btn-secondary !px-2.5" aria-label="Next week"><ChevronRight size={17} /></Link>
              : <span className="btn-secondary pointer-events-none !px-2.5 opacity-40" aria-hidden><ChevronRight size={17} /></span>}
          </div>
        }
      />

      {saved && (
        <div role="status" className="mb-4 flex items-center gap-3 rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-900 ring-1 ring-emerald-200">
          <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
          <span className="flex-1">{saved === "confirmed" ? "Saved and confirmed." : "Saved. Confirm it once the figures are checked."}</span>
          <Link href={`/offerings?month=${date.slice(0, 7)}`} className="text-xs font-semibold text-emerald-700 hover:underline">See the month</Link>
        </div>
      )}

      {future && !week ? (
        <div className="card flex flex-col items-center gap-2 p-10 text-center">
          <CalendarDays size={28} className="text-brand-600" />
          <p className="font-bold">This service hasn&apos;t happened yet</p>
          <p className="max-w-sm text-sm text-muted">Offerings can be recorded on {longDate(date)} or after.</p>
          <Link href={`/offerings/${lastSabbath()}`} className="btn-secondary mt-2">Go to the latest service</Link>
        </div>
      ) : (
      <WeekForm key={`${date}-${week?.updatedAt?.getTime() ?? 0}`} date={date} items={list} initial={initial} locked={locked} currency={org.currency} notes={week?.notes ?? ""} fromDepartments={fromDepartments} prefilled={prefilled} />
      )}

      {canEdit && week && (
        <div className="mt-6 flex flex-wrap gap-2">
          {week.confirmedAt ? (
            <form action={reopenWeek}><input type="hidden" name="date" value={date} />
              <SubmitButton className="btn-secondary" confirm="Reopen this week to correct it? It will need confirming again."><LockOpen size={16} /> Reopen to correct</SubmitButton></form>
          ) : (
            <form action={deleteWeek}><input type="hidden" name="date" value={date} />
              <SubmitButton className="btn-ghost !text-rose-600" confirm="Delete this week's figures?"><Trash2 size={16} /> Delete this week</SubmitButton></form>
          )}
        </div>
      )}
      {/* phones: room under the last button so the pinned total never covers it */}
      <div className="h-28 xl:hidden" aria-hidden />
    </>
  );
}
