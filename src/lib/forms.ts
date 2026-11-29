import "server-only";
import { db } from "./db";
import type { CurrentUser } from "./auth";
import { approverKindLabel } from "./workflow";

export async function typeInfo(typeId: string, lineManagerLabel: string) {
  const t = await db.requestType.findUniqueOrThrow({ where: { id: typeId }, include: { steps: { orderBy: { order: "asc" } } } });
  const roles = await db.role.findMany();
  const users = await db.user.findMany({ where: { id: { in: t.steps.map((s) => s.approverUserId).filter(Boolean) as string[] } } });
  return {
    id: t.id, name: t.name, icon: t.icon, color: t.color, description: t.description, category: t.category,
    hasAmount: t.hasAmount, hasLineItems: t.hasLineItems, requirePayee: t.requirePayee, requireAttachment: t.requireAttachment,
    steps: t.steps.map((s) => ({
      name: s.name,
      minAmount: s.minAmount,
      who:
        s.approverKind === "ROLES"
          ? (s.approverRoles ?? "").split(",").map((k) => roles.find((r) => r.key === k.trim())?.name ?? k).join(" or ")
          : s.approverKind === "USER"
            ? (users.find((u) => u.id === s.approverUserId)?.name ?? "Specific person")
            : approverKindLabel(s.approverKind, lineManagerLabel),
    })),
  };
}

export async function departmentsFor(user: CurrentUser) {
  if (user.hasOversight) return db.department.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  return db.department.findMany({
    where: { isActive: true, id: { in: [...user.departmentIds, ...user.elderDepartmentIds] } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}
