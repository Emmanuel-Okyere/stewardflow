import "server-only";
import type { Prisma } from "@prisma/client";

/** Pending approval steps where this user is one of the approvers */
export const myQueueWhere = (userId: string): Prisma.RequestApprovalWhereInput => ({
  status: "PENDING",
  request: { status: "PENDING" },
  candidates: { some: { userId } },
});

export const requestListInclude = {
  type: true,
  department: true,
  forDepartment: { select: { name: true } },
  requester: { select: { id: true, name: true } },
  approvals: { where: { status: "PENDING" }, select: { name: true } },
} satisfies Prisma.RequestInclude;
