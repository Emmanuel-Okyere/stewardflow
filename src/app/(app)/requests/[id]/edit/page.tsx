import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { departmentsFor, typeInfo } from "@/lib/forms";
import { maxRequestBytes, maxUploadBytes } from "@/lib/storage";
import { PageHeader } from "@/components/ui";
import { RequestForm } from "@/components/RequestForm";
import { titleOptions } from "@/lib/request-titles";
import { allDepartments, formBudgets, formPeople } from "@/lib/forms";

export const metadata = { title: "Edit request" };

export default async function EditRequest({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const org = await requireOrg();
  const { id } = await params;
  const r = await db.request.findUnique({ where: { id }, include: { lineItems: { orderBy: { sortOrder: "asc" } }, type: { select: { category: true } }, _count: { select: { attachments: true } } } });
  if (!r || r.requesterId !== user.id) notFound();
  if (!["DRAFT", "RETURNED"].includes(r.status)) redirect(`/requests/${id}`);
  return (
    <>
      <PageHeader title={`Edit ${r.refNo}`} back={{ href: `/requests/${id}`, label: "Back to request" }} />
      <RequestForm
        type={await typeInfo(r.typeId, org.lineManagerLabel)}
        departments={await departmentsFor(user, r.type.category)}
        everyDepartment={await allDepartments()}
        people={await formPeople()}
        titleOptions={await titleOptions(r.type.category)}
        me={user.name}
        currency={org.currency}
        budgets={r.type.category === "EXPENSE" ? await formBudgets(await departmentsFor(user, r.type.category)) : undefined}
        maxFileMb={maxUploadBytes() / 1024 / 1024}
        maxTotalMb={maxRequestBytes() / 1024 / 1024}
        existingAttachments={r._count.attachments}
        initial={{
          id: r.id,
          title: r.title,
          description: r.description,
          departmentId: r.departmentId,
          forDepartmentId: r.forDepartmentId,
          remitFor: r.districtFor ? `district:${r.districtFor.toISOString().slice(0, 7)}` : r.conferenceFor ? `conference:${r.conferenceFor.toISOString().slice(0, 7)}` : null,
          payee: r.payee,
          neededBy: r.neededBy ? r.neededBy.toISOString().slice(0, 10) : null,
          amount: r.amount,
          expenseNature: r.expenseNature,
          items: r.lineItems.map((li) => ({ description: li.description, quantity: String(li.quantity), unitPrice: String(li.unitPrice) })),
        }}
      />
    </>
  );
}
