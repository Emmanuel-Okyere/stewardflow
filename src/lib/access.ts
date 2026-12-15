import "server-only";
import type { Prisma } from "@prisma/client";
import type { CurrentUser } from "./auth";

/**
 * Visibility rules
 *  - Oversight roles (First Elder, Pastor, Treasurer, Admin…) see everything
 *  - Everyone sees their own requests
 *  - Members see requests raised in departments they currently belong to
 *  - Elders in charge see requests of the departments they oversee
 *  - Anyone who is (or was) an approver on a request can see it
 */
export function visibleRequestsWhere(u: CurrentUser): Prisma.RequestWhereInput {
  if (u.hasOversight) return {};
  return {
    OR: [
      { requesterId: u.id },
      { departmentId: { in: [...u.departmentIds, ...u.elderDepartmentIds] }, status: { not: "DRAFT" } },
      // spending done for their department by another (e.g. Administration)
      { forDepartmentId: { in: [...u.departmentIds, ...u.elderDepartmentIds] }, status: { not: "DRAFT" } },
      { requester: { reportsToId: u.id }, status: { not: "DRAFT" } },
      { approvals: { some: { OR: [{ candidates: { some: { userId: u.id } } }, { actedById: u.id }] } } },
    ],
  };
}

export async function canViewRequest(u: CurrentUser, requestId: string) {
  const { db } = await import("./db");
  const r = await db.request.findFirst({ where: { AND: [{ id: requestId }, visibleRequestsWhere(u)] }, select: { id: true } });
  return !!r;
}

/** Request types the user may create */
export function creatableTypesWhere(u: CurrentUser): Prisma.RequestTypeWhereInput {
  if (u.isAdmin) return { isActive: true };
  return {
    isActive: true,
    OR: [{ creators: { none: {} } }, { creators: { some: { role: { key: { in: u.roleKeys } } } } }],
  };
}
