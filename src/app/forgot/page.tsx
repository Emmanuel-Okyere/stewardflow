import { db } from "@/lib/db";
import { AuthFrame } from "../login/AuthFrame";
import { ForgotForm } from "./ForgotForm";

export const metadata = { title: "Forgot password" };
export const dynamic = "force-dynamic"; // always the current church name

export default async function Forgot() {
  const org = await db.organization.findUnique({ where: { id: "org" } });
  return (
    <AuthFrame orgName={org?.name} tagline={org?.tagline}>
      <ForgotForm sms={org?.smsOn ?? true} />
    </AuthFrame>
  );
}
