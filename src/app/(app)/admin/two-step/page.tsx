import { requireAdmin } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { TwoStepList } from "./TwoStepList";

export const metadata = { title: "Two-step sign-in" };

export default async function TwoStepAdmin() {
  await requireAdmin();
  const [org, users] = await Promise.all([
    requireOrg(),
    db.user.findMany({
      where: { isActive: true },
      select: { id: true, name: true, twoStep: true, totpSecret: true, roles: { select: { role: { select: { name: true } } } } },
      orderBy: { name: "asc" },
    }),
  ]);
  const people = users.map((u) => ({ id: u.id, name: u.name, on: u.twoStep, ready: !!u.totpSecret, roles: u.roles.map((r) => r.role.name) }));
  return (
    <>
      <PageHeader title="Two-step sign-in" subtitle="A code from an authenticator app, asked for on new devices" />
      <TwoStepList people={people} forNew={org.twoStepNew} />
    </>
  );
}
