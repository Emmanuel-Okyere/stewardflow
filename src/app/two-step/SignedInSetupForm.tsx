"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { StickyForm } from "@/components/StickyForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash } from "@/components/ui";
import { CodeInput } from "@/components/CodeInput";
import { AuthenticatorSetup, Step, type Setup } from "@/components/AuthenticatorSetup";
import { setUpSignedIn } from "./actions";

export function SignedInSetupForm({ initial, replacing, required, logout }: {
  initial: { setup: Setup; sealed: string };
  replacing: boolean;
  required: boolean;
  logout: () => Promise<void>;
}) {
  const [state, action] = useActionState(setUpSignedIn, null);
  const [{ setup, sealed }] = useState(initial); // keep the code on screen the one that was scanned
  return (
    <>
      <StickyForm action={action} className="no-stars space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-ink">{replacing ? "Change your authenticator" : "Protect your account"}</h1>
          <p className="mt-1 text-sm text-muted">
            {replacing ? "Your old app and backup codes stop working." : "You do this once. After that, you're only asked for a code on a new device."}
          </p>
        </div>
        <input type="hidden" name="setup" value={sealed} />
        <AuthenticatorSetup setup={setup} />
        <Step n={3} title={replacing ? "Enter the code from the new phone" : "Enter the code it shows"}>
          <label className="sr-only" htmlFor="code">Code</label>
          <CodeInput focus={false} />
        </Step>
        {replacing && (
          <Step n={4} title="Enter a code from the old phone, or a backup code">
            <label className="sr-only" htmlFor="current">Current code</label>
            <CodeInput id="current" name="current" backup focus={false} />
          </Step>
        )}
        <Flash error={state?.error} />
        <SubmitButton className="btn-primary w-full !py-3">Finish</SubmitButton>
      </StickyForm>
      {required
        ? <form action={logout}><button className="btn-ghost mt-3 w-full">Sign out</button></form>
        : <Link href="/profile" className="btn-ghost mt-3 w-full">Cancel</Link>}
    </>
  );
}
