import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { AuthFrame } from "../login/AuthFrame";
import { SetupForm } from "./SetupForm";

export const metadata = { title: "Set up your church" };

export const dynamic = "force-dynamic"; // checks the database on each visit, never while building

export default async function SetupPage() {
  if (await db.organization.findUnique({ where: { id: "org" } })) redirect("/login");
  return (
    <AuthFrame>
      <h1 className="text-2xl font-extrabold text-ink">Set up StewardFlow</h1>
      <p className="mb-7 mt-1 text-sm text-muted">Add your church and the first administrator.</p>
      <SetupForm />
    </AuthFrame>
  );
}
