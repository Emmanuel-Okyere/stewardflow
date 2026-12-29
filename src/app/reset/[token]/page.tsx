import Link from "next/link";
import { db } from "@/lib/db";
import { resetUser } from "@/lib/reset";
import { AuthFrame } from "../../login/AuthFrame";
import { ResetForm } from "./ResetForm";

export const metadata = { title: "New password", referrer: "no-referrer" as const, robots: { index: false } };

export default async function Reset({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [user, org] = await Promise.all([resetUser(token), db.organization.findUnique({ where: { id: "org" } })]);
  return (
    <AuthFrame orgName={org?.name} tagline={org?.tagline}>
      {user ? (
        <>
          <h1 className="text-2xl font-extrabold text-ink">Choose a new password</h1>
          <p className="mb-7 mt-1 break-words text-sm text-muted">{user.email}</p>
          <ResetForm token={token} email={user.email} />
        </>
      ) : (
        <>
          <h1 className="text-2xl font-extrabold text-ink">Link expired</h1>
          <p className="mt-2 text-sm text-muted">This link has expired or was already used.</p>
          <Link href="/forgot" className="btn-primary mt-6 w-full">Get a new link</Link>
        </>
      )}
    </AuthFrame>
  );
}
