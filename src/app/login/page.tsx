import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { AuthFrame } from "./AuthFrame";
import { LoginForm } from "./LoginForm";
import { InstallButton } from "@/components/InstallApp";

export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic"; // checks the database on each visit, never while building

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const org = await db.organization.findUnique({ where: { id: "org" } });
  if (!org) redirect("/setup");
  const { next } = await searchParams;
  if (await getCurrentUser()) redirect(safeNext(next) ?? "/dashboard");
  return (
    <AuthFrame orgName={org.name} tagline={org.tagline}>
      <h1 className="text-2xl font-extrabold text-ink">Welcome back</h1>
      <p className="mb-7 mt-1 text-sm text-muted">
        {next?.startsWith("/requests/") ? "Sign in to view the request." : "Sign in to continue."}
      </p>
      <LoginForm next={next ?? ""} />
      <InstallButton className="btn-ghost mx-auto mt-4" />
    </AuthFrame>
  );
}
