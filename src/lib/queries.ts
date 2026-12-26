import "server-only";
import type { Prisma } from "@prisma/client";

/** Pending approval steps where this user is one of the approvers */
export const myQueueWhere = (userId: string): Prisma.RequestApprovalWhereInput => ({
  status: "PENDING",
  request: { status: "PENDING" },
  candidates: { some: { userId } },
});

/** Paid expenses this person can confirm receiving: their departments' money, unless they paid it out themselves */
export const myAckWhere = (u: { id: string; departmentIds: string[] }): Prisma.RequestWhereInput => ({
  status: "APPROVED",
  ackDueAt: { not: null },
  ackAt: null,
  settledById: { not: u.id },
  OR: [
    { departmentId: { in: u.departmentIds } },
    { forDepartmentId: { in: u.departmentIds } },
    // a department with no members: the requester confirms
    { requesterId: u.id, department: { memberships: { none: { isActive: true } } } },
  ],
});

export const requestListInclude = {
  type: true,
  department: true,
  forDepartment: { select: { name: true } },
  requester: { select: { id: true, name: true } },
  approvals: { where: { status: "PENDING" }, select: { name: true } },
} satisfies Prisma.RequestInclude;
