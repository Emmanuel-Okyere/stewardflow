import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { newSecret, otpauth, seal } from "@/lib/two-step";
import { qrPath } from "@/lib/qr";
import { AuthFrame } from "../login/AuthFrame";
import { logout } from "../auth-actions";
import { SignedInSetupForm } from "./SignedInSetupForm";

export const metadata = { title: "Two-step sign-in" };

export default async function TwoStep() {
  const user = await requireUser();
  const org = await requireOrg();
  const secret = newSecret();
  const uri = otpauth(secret, user.email);
  return (
    <AuthFrame orgName={org.name} tagline={org.tagline}>
      <SignedInSetupForm
        initial={{ setup: { secret, uri, qr: qrPath(uri) }, sealed: seal("setup", { user: user.id, secret, exp: Date.now() + 30 * 60_000 }) }}
        replacing={user.twoStepReady}
        required={user.twoStep && !user.twoStepReady}
        logout={logout}
      />
    </AuthFrame>
  );
}
