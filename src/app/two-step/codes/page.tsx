import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { readCodes } from "@/lib/signin";
import { AuthFrame } from "../../login/AuthFrame";
import { BackupCodes } from "./BackupCodes";

export const metadata = { title: "Backup codes" };

export default async function Codes() {
  const user = await requireUser();
  const [c, org] = await Promise.all([readCodes(user.id), requireOrg()]);
  if (!c) redirect("/dashboard");
  return (
    <AuthFrame orgName={org.name} tagline={org.tagline}>
      <BackupCodes codes={c.codes} />
    </AuthFrame>
  );
}
