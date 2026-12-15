import { CalendarClock } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { positionLabel } from "@/lib/format";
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
      include: { memberships: { where: { isActive: true }, include: { user: true }, orderBy: { position: "asc" } } },
    }),
    db.user.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      include: { memberships: { where: { isActive: true }, include: { department: true } } },
    }),
  ]);
  const people = users.map((u) => ({
    id: u.id,
    name: u.name,
    sub: u.memberships.map((m) => `${m.department.code}${m.position !== "MEMBER" ? ` · ${positionLabel[m.position]}` : ""}`).join(", ") || "No department",
  }));

  return (
    <>
      <PageHeader
        title="New church year"
        subtitle="Keep, move or end each person's term, add new officers, and set each Elder in Charge."
      />
      <ActionForm action={applyChurchYear} confirm="Apply these changes to the church year?" submit={<><CalendarClock size={16} /> Apply changes</>} className="space-y-5" submitClass="btn-primary sticky bottom-4 w-full shadow-xl sm:w-auto">
        {depts.map((d) => (
          <ChurchYearSection
            key={d.id}
            elderLabel={org.lineManagerLabel}
            people={people}
            others={depts.filter((x) => x.id !== d.id).map((x) => ({ id: x.id, name: x.name }))}
            dept={{
              id: d.id, name: d.name, code: d.code, color: d.color, elderId: d.elderInChargeId,
              members: d.memberships.map((m) => ({ id: m.id, name: m.user.name, position: m.position })),
            }}
          />
        ))}
      </ActionForm>
    </>
  );
}
