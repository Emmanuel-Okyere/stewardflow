import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { fileUrl } from "@/lib/storage";
import { myAckWhere, myQueueWhere } from "@/lib/queries";
import { planningQueue } from "@/lib/planning";
import { AppShell } from "@/components/AppShell";
import { PushSync } from "@/components/PushNotifications";
import { pushPublicKey } from "@/lib/push";
import { logout } from "../auth-actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (user.twoStep && !user.twoStepReady) redirect("/two-step"); // turned on for them: set up the app first
  const [org, requestCount, planningItems, ackCount] = await Promise.all([
    requireOrg(),
    db.requestApproval.count({ where: myQueueWhere(user.id) }),
    planningQueue(user),
    db.request.count({ where: myAckWhere(user) }),
  ]);
  const pendingCount = requestCount + planningItems.length + ackCount;
  return (
    <AppShell
      user={{
        name: user.name,
        email: user.email,
        roles: user.roles.map((r) => r.role.name),
        isAdmin: user.isAdmin,
        hasSignature: !!user.signatureKey,
        canViewReports: user.canViewReports,
        canAudit: user.canAudit,
        canFinance: user.canFinance,
        hasDepartment: user.officerDepartmentIds.length + user.elderDepartmentIds.length > 0 || user.isAdmin || user.canFinance || user.canAudit,
      }}
      org={{ name: org.name, logoUrl: fileUrl(org.logoKey) }}
      pendingCount={pendingCount}
      logout={logout}
    >
      <PushSync publicKey={pushPublicKey()} sessionId={user.sessionId} />
      {children}
    </AppShell>
  );
}
