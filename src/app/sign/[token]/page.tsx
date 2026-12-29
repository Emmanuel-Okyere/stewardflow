import { CheckCircle2, LinkIcon } from "lucide-react";
import { getOrg } from "@/lib/org";
import { openSigningLink } from "@/lib/outside";
import { SignForm } from "./SignForm";

export const metadata = { title: "Sign for money received", referrer: "no-referrer" as const, robots: { index: false } };

export default async function Sign({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [r, org] = await Promise.all([openSigningLink(token), getOrg()]);
  return (
    <main className="min-h-dvh bg-canvas px-4 py-8">
      <div className="mx-auto max-w-md">
        <p className="mb-5 text-center font-bold text-ink">{org?.name}</p>
        {!r ? (
          <div className="card p-6 text-center">
            <LinkIcon className="mx-auto text-muted" size={28} />
            <h1 className="mt-3 text-xl font-extrabold">This link can&apos;t be used</h1>
            <p className="mt-1 text-sm text-muted">It has expired or was replaced. Ask the church for a new one.</p>
          </div>
        ) : r.signed ? (
          <div className="card p-6 text-center">
            <CheckCircle2 className="mx-auto text-emerald-600" size={36} />
            <h1 className="mt-3 text-xl font-extrabold">Thank you, {r.name}</h1>
            <p className="mt-1 text-sm text-muted">You signed for {r.amount}.</p>
          </div>
        ) : (
          <SignForm token={token} name={r.name} amount={r.amount} title={r.title} refNo={r.refNo} />
        )}
      </div>
    </main>
  );
}
