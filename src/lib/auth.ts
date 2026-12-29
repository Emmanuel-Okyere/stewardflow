import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { ACCESS_COOKIE, bearer, verifyAccessToken } from "./session";
import { isSessionActive } from "./tokens";
import { formerCutoff, handoverTick } from "./handover";

export const getCurrentUser = cache(async () => {
  const jar = await cookies();
  const token = jar.get(ACCESS_COOKIE)?.value ?? bearer((await headers()).get("authorization"));
  const claims = await verifyAccessToken(token);
  if (!claims) return null;
  // Signing out (or reuse detection) revokes the session immediately, even before the JWT expires
  if (!(await isSessionActive(claims.sessionId))) return null;
  await handoverTick();
  const user = await db.user.findUnique({
    where: { id: claims.userId },
    include: {
      roles: { include: { role: true } },
      // in office now, appointed but not started yet, or recently left
      memberships: {
        where: { OR: [{ isActive: true }, { incoming: true }, { position: { not: "MEMBER" }, endDate: { gte: formerCutoff() } }] },
        include: { department: true },
      },
      eldersOf: { where: { isActive: true } },
      committees: { include: { committee: true } },
    },
  });
  if (!user || !user.isActive) return null;
  const roleKeys = user.roles.map((r) => r.role.key);
  const all = user.memberships;
  const memberships = all.filter((m) => m.isActive);
  const { totpSecret, backupCodes, ...safe } = user;
  return {
    ...safe,
    /** Two-step sign-in: their app is set up / unused backup codes */
    twoStepReady: !!totpSecret,
    backupCodesLeft: backupCodes.split(",").filter(Boolean).length,
    memberships,
    /** Officer positions with their dates, including those starting soon or just ended (for plans and reports) */
    terms: all.filter((m) => m.position !== "MEMBER").map((m) => ({
      departmentId: m.departmentId, start: m.startDate, end: m.endDate,
      state: m.isActive ? ("active" as const) : m.incoming ? ("incoming" as const) : ("former" as const),
    })),
    sessionId: claims.sessionId,
    roleKeys,
    isAdmin: user.roles.some((r) => r.role.isAdmin),
    hasOversight: user.roles.some((r) => r.role.oversight || r.role.isAdmin),
    departmentIds: memberships.map((m) => m.departmentId),
    elderDepartmentIds: user.eldersOf.map((d) => d.id),
    /** Expense and income reports on the Requests page: administrators and the treasury */
    canFinance: user.roles.some((r) => r.role.isAdmin || ["TREASURER", "ASST_TREASURER"].includes(r.role.key)),
    /** Audit page and audit packs: administrators, auditors and the treasury */
    canAudit: user.roles.some((r) => r.role.isAdmin || ["AUDITOR", "TREASURER", "ASST_TREASURER"].includes(r.role.key)),
    /** Analytics (finance & activity reports) */
    canViewReports: user.roles.some((r) => r.role.reportsAccess || r.role.isAdmin),
    /** Committee kinds this person sits on: BUDGET, PROGRAMME, GENERAL */
    committeeKinds: [...new Set(user.committees.map((c) => c.committee.kind))],
    /** Officer positions (anything above plain member) by department */
    officerDepartmentIds: memberships.filter((m) => m.position !== "MEMBER").map((m) => m.departmentId),
  };
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/** A same-site path we can safely send someone back to after sign-in */
export function safeNext(path: string | null | undefined) {
  return path && path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/login") ? path : null;
}

export async function requireUser() {
  const u = await getCurrentUser();
  if (!u) {
    // e.g. an approver opening an email/SMS link after their session ended:
    // sign in first, then land straight on the request they were sent
    const back = safeNext((await headers()).get("x-return-to"));
    redirect(back ? `/login?next=${encodeURIComponent(back)}` : "/login");
  }
  return u;
}

export async function requireAdmin() {
  const u = await requireUser();
  if (!u.isAdmin) redirect("/dashboard");
  return u;
}
