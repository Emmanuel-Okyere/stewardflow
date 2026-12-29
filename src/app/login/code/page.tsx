import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { currentChallenge } from "@/lib/signin";
import { otpauth } from "@/lib/two-step";
import { qrPath } from "@/lib/qr";
import { AuthFrame } from "../AuthFrame";
import { CodeForm, FirstSetupForm } from "./CodeForms";

export const metadata = { title: "Two-step sign-in" };

export default async function Code() {
  const c = await currentChallenge();
  if (!c) redirect("/login");
  const org = await db.organization.findUnique({ where: { id: "org" } });
  const uri = c.secret ? otpauth(c.secret, c.user.email) : "";
  return (
    <AuthFrame orgName={org?.name} tagline={org?.tagline}>
      {c.secret ? <FirstSetupForm setup={{ secret: c.secret, uri, qr: qrPath(uri) }} /> : <CodeForm name={c.user.name.split(" ")[0]!} />}
    </AuthFrame>
  );
}
