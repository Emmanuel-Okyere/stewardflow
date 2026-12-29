import "server-only";
import { db } from "./db";
import { auxiliaryBalances, deptBudgets } from "./budget";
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

/** Roles that can raise requests / record income for any department */
const ALL_DEPARTMENT_ROLES = ["TREASURER", "ASST_TREASURER", "PASTOR", "FIRST_ELDER", "AUDITOR"];
export const anyDepartment = (user: CurrentUser) => user.isAdmin || user.roleKeys.some((k) => ALL_DEPARTMENT_ROLES.includes(k));

/** Departments a person can raise a request or record income for: their own (and those they oversee as Elder); the roles above, all */
export async function departmentsFor(user: CurrentUser, _category?: string) {
  void _category;
  if (anyDepartment(user)) return db.department.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, spendsForOthers: true } });
  return db.department.findMany({
    where: { isActive: true, id: { in: [...user.departmentIds, ...user.elderDepartmentIds] } },
    orderBy: { name: "asc" },
    select: { id: true, name: true, spendsForOthers: true },
  });
}

/** Active members with the departments they belong to (for "Pay to" and "Brought in by" on the request form) */
export async function formPeople() {
  const users = await db.user.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, memberships: { where: { isActive: true }, select: { departmentId: true } } },
  });
  return users.map((u) => ({ id: u.id, name: u.name, deptIds: u.memberships.map((m) => m.departmentId) }));
}

/** Every active department, for "Spent for" when a department (e.g. Administration) spends on behalf of others */
export function allDepartments() {
  return db.department.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
}

/** Budget positions for the departments a person can raise expenses for (all of them if one spends for others) */
export async function formBudgets(departments: { id: string; spendsForOthers?: boolean }[]) {
  const year = new Date().getUTCFullYear();
  const ids = departments.some((d) => d.spendsForOthers) ? (await allDepartments()).map((d) => d.id) : departments.map((d) => d.id);
  const [all, aux] = await Promise.all([deptBudgets(year, { departmentIds: ids }), auxiliaryBalances(year)]);
  return { year, positions: Object.fromEntries(ids.map((id) => { const b = all.get(id)!; return [id, { allocated: b.allocated, taken: b.taken, waiting: b.waiting, auxiliary: aux.get(id)?.balance ?? null }]; })) };
}
