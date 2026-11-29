import { db } from "@/lib/db";
import { AuthFrame } from "../../login/AuthFrame";
import { OnboardForm } from "./OnboardForm";

export const metadata = { title: "Join" };

export default async function Onboard({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [user, org] = await Promise.all([
    db.user.findUnique({ where: { inviteToken: token } }),
    db.organization.findUnique({ where: { id: "org" } }),
  ]);
  const valid = user && user.inviteExpires && user.inviteExpires > new Date();
  return (
    <AuthFrame orgName={org?.name} tagline={org?.tagline}>
      {valid ? (
        <>
          <p className="text-sm font-semibold text-brand-600">Welcome, {user.name.split(" ")[0]}</p>
          <h1 className="mt-1 text-2xl font-extrabold text-ink">Set up your account</h1>
          <p className="mb-6 mt-1 text-sm text-muted">
            Choose a password and add your signature.
          </p>
          <OnboardForm token={token} name={user.name} />
        </>
      ) : (
        <>
          <h1 className="text-2xl font-extrabold text-ink">Link expired</h1>
          <p className="mt-2 text-sm text-muted">Ask your church administrator for a new invite.</p>
        </>
      )}
    </AuthFrame>
  );
}
