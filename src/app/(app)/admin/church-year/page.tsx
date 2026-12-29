import { CalendarClock } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { date, positionLabel } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { ChurchYearSection } from "@/components/ChurchYearSection";
import { applyChurchYear } from "../actions";

export const metadata = { title: "Church year" };

export default async function ChurchYear() {
  await requireAdmin();
  const org = await requireOrg();
  const [depts, users] = await Promise.all([
    db.department.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      include: { memberships: { where: { OR: [{ isActive: true }, { incoming: true }] }, include: { user: true }, orderBy: { position: "asc" } } },
    }),
    db.user.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      include: { memberships: { where: { isActive: true }, include: { department: true } } },
    }),
  ]);
  // default: the next church year, or the date already planned
  const planned = depts.flatMap((d) => [d.nextElderFrom, ...d.memberships.map((m) => (m.incoming ? m.startDate : m.endDate))]).find((x): x is Date => !!x);
  const today = new Date();
  const month = org.yearStartMonth || 1;
  const nextYear = new Date(Date.UTC(today.getUTCFullYear() + (today.getUTCMonth() + 1 >= month ? 1 : 0), month - 1, 1));
  const startsOn = (planned ?? nextYear).toISOString().slice(0, 10);
  const people = users.map((u) => ({
    id: u.id,
    name: u.name,
    sub: u.memberships.map((m) => `${m.department.code}${m.position !== "MEMBER" ? ` · ${positionLabel[m.position]}` : ""}`).join(", ") || "No department",
  }));

  return (
    <>
      <PageHeader
        title="New church year"
        subtitle="Until the start date, current officers stay in office and new ones can prepare their budget and programmes."
      />
      <ActionForm action={applyChurchYear} confirm="Apply these changes to the church year?" submit={<><CalendarClock size={16} /> Apply changes</>} className="space-y-5" submitClass="btn-primary sticky bottom-4 w-full shadow-xl sm:w-auto">
        <section className="card p-5 sm:flex sm:items-center sm:gap-4">
          <label className="flex-1 font-bold" htmlFor="startsOn">New officers start on</label>
          <input id="startsOn" name="startsOn" type="date" required defaultValue={startsOn} className="input mt-2 sm:mt-0 sm:!w-48" />
        </section>
        {depts.map((d) => (
          <ChurchYearSection
            key={d.id}
            elderLabel={org.lineManagerLabel}
            people={people}
            others={depts.filter((x) => x.id !== d.id).map((x) => ({ id: x.id, name: x.name }))}
            dept={{
              id: d.id, name: d.name, code: d.code, color: d.color, elderId: d.nextElderFrom ? d.nextElderId : d.elderInChargeId,
              elderFrom: d.nextElderFrom ? date(d.nextElderFrom) : null,
              members: d.memberships.filter((m) => m.isActive).map((m) => ({ id: m.id, name: m.user.name, position: m.position, leaves: m.endDate ? date(m.endDate) : null })),
              incoming: d.memberships.filter((m) => m.incoming).map((m) => ({ id: m.id, name: m.user.name, position: positionLabel[m.position] ?? m.position, from: date(m.startDate) })),
            }}
          />
        ))}
      </ActionForm>
    </>
  );
}
