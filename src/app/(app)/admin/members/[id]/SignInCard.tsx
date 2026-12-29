"use client";
import { useActionState, useState } from "react";
import { Check, Copy, KeyRound, Mail, ShieldCheck, Smartphone } from "lucide-react";
import { StickyForm } from "@/components/StickyForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash } from "@/components/ui";
import { resetAuthenticator, sendPasswordLink, setTempPassword, setTwoStep } from "../../two-step/actions";

export function SignInCard({ id, name, self, hasPassword, temp, twoStep, ready }: { id: string; name: string; self: boolean; hasPassword: boolean; temp: string | null; twoStep: boolean; ready: boolean }) {
  const [link, sendLink] = useActionState(sendPasswordLink, null);
  const [made, makeTemp] = useActionState(setTempPassword, null);
  const [reset, doReset] = useActionState(resetAuthenticator, null);
  const [copied, setCopied] = useState(false);
  const first = name.split(" ")[0];
  const who = <input type="hidden" name="id" value={id} />;
  return (
    <section className="card space-y-5 p-5">
      {hasPassword && (
        <div>
          <h2 className="mb-3 font-bold">Password</h2>
          <div className="space-y-2">
            <Flash error={link?.error ?? made?.error} ok={link?.ok} />
            {made?.password ? (
              <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="status">
                <p className="font-bold">Temporary password</p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <code className="text-base font-bold text-ink">{made.password}</code>
                  <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={() => navigator.clipboard.writeText(made.password!).then(() => setCopied(true), () => {})}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}</button>
                </div>
                <p className="mt-1 text-xs">Give it to {first} yourself. It won&apos;t be shown again, and works for 3 days.</p>
              </div>
            ) : temp && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Temporary password not used yet. It ends {temp}.</p>}
            <StickyForm action={sendLink}>{who}<SubmitButton className="btn-secondary w-full !py-2 text-sm" confirm={`Send ${first} a link to choose a new password?`}><Mail size={15} /> Send reset link</SubmitButton></StickyForm>
            {!self && <StickyForm action={makeTemp}>{who}<SubmitButton className="btn-ghost w-full !py-2 text-sm" confirm={`Set a temporary password for ${name}? Their password stops working and they are signed out everywhere.`}><KeyRound size={15} /> Temporary password</SubmitButton></StickyForm>}
          </div>
        </div>
      )}
      <div>
        <h2 className="mb-3 flex items-center justify-between gap-2 font-bold">
          Two-step sign-in
          <span className={`chip ${!twoStep ? "bg-slate-100 text-slate-600" : ready ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{!twoStep ? "Off" : ready ? "Set up" : "Not set up yet"}</span>
        </h2>
        <div className="space-y-2">
          <Flash error={reset?.error} ok={reset?.ok} />
          {ready && <StickyForm action={doReset}>{who}<SubmitButton className="btn-secondary w-full !py-2 text-sm" confirm={`Reset ${name}'s authenticator? They are signed out everywhere and set it up again on their next sign-in.`}><Smartphone size={15} /> Lost phone: reset</SubmitButton></StickyForm>}
          <form action={setTwoStep}>
            {who}<input type="hidden" name="to" value={twoStep ? "off" : "on"} />
            <SubmitButton className={`${twoStep ? "btn-ghost" : "btn-secondary"} w-full !py-2 text-sm`} confirm={twoStep ? `Switch off two-step sign-in for ${name}? Their password alone will be enough on any device.` : `Turn on two-step sign-in for ${name}? They'll set it up the next time they open StewardFlow.`}><ShieldCheck size={15} /> {twoStep ? "Turn off" : "Turn on"}</SubmitButton>
          </form>
        </div>
      </div>
    </section>
  );
}
