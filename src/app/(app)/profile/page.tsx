import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { fileUrl } from "@/lib/storage";
import { date, positionLabel } from "@/lib/format";
import { db } from "@/lib/db";
import { Avatar, PageHeader } from "@/components/ui";
import { SignatureForm, SimpleForm } from "@/components/SignatureForm";
import { changePassword, revokeOtherSessions, revokeSession, saveSignature, updateProfile } from "./actions";
import { listSessions } from "@/lib/tokens";
import { ago } from "@/lib/format";
import { SubmitButton } from "@/components/SubmitButton";
import { PasswordInput } from "@/components/PasswordInput";
import Link from "next/link";
import { Monitor, ShieldCheck, Smartphone } from "lucide-react";
import { displayPhone } from "@/lib/phone";
import { PushRow } from "@/components/PushNotifications";
import { pushPublicKey } from "@/lib/push";

export const metadata = { title: "My profile" };

export default async function Profile({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const user = await requireUser();
  const org = await requireOrg();
  const { welcome } = await searchParams;
  const sessions = await listSessions(user.id);
  const manager = user.reportsToId ? await db.user.findUnique({ where: { id: user.reportsToId } }) : null;
  return (
    <>
      <PageHeader title="My profile" />
      {welcome && (
        <div className="brand-gradient mb-6 rounded-2xl p-5 text-white">
          <p className="text-lg font-bold">Welcome to StewardFlow</p>
          <p className="text-sm text-white/85">Add your signature below, then head to <b>Church settings</b>, <b>Departments</b> and <b>Members</b> to finish setting up.</p>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
        <div className="space-y-6">
          <section className="card p-5 text-center">
            <div className="flex justify-center"><Avatar name={user.name} size={72} /></div>
            <p className="mt-3 text-lg font-bold">{user.title ? `${user.title} ` : ""}{user.name}</p>
            <p className="text-sm text-muted">{user.email}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {user.roles.map((r) => <span key={r.roleId} className="chip bg-brand-50 text-brand-700">{r.role.name}</span>)}
            </div>
            <dl className="mt-5 space-y-2 border-t border-line pt-4 text-left text-sm">
              <div className="flex justify-between gap-2"><dt className="text-muted">{org.lineManagerLabel}</dt><dd className="font-semibold">{manager?.name ?? "Department default"}</dd></div>
              {user.memberships.map((m) => (
                <div key={m.id} className="flex justify-between gap-2"><dt className="text-muted">{m.department.name}</dt><dd className="font-semibold">{positionLabel[m.position]}</dd></div>
              ))}
              {user.eldersOf.map((d) => (
                <div key={d.id} className="flex justify-between gap-2"><dt className="text-muted">{d.name}</dt><dd className="font-semibold">{org.lineManagerLabel}</dd></div>
              ))}
            </dl>
          </section>
          <section className="card p-5">
            <h2 className="mb-4 font-bold">Details</h2>
            <SimpleForm action={updateProfile} submit="Save details">
              <div><label className="label">Title</label><input name="title" defaultValue={user.title ?? ""} className="input" placeholder="Elder, Deaconess, Bro., Sis." /></div>
              <div><label className="label">Full name</label><input name="name" defaultValue={user.name} className="input" required /></div>
              <div><label className="label">Mobile number</label><input name="phone" type="tel" defaultValue={displayPhone(user.phone)} className="input" placeholder="024 412 3456" /></div>
              <fieldset className="space-y-2 rounded-xl bg-canvas p-3">
                <legend className="label !mb-0 px-1">Notifications</legend>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="notifyEmail" defaultChecked={user.notifyEmail} className="h-4 w-4 accent-brand-600" /> Email</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="notifySms" defaultChecked={user.notifySms} className="h-4 w-4 accent-brand-600" /> SMS {!org.smsOn ? <span className="text-xs text-muted">(turned off by the church)</span> : !user.phone && <span className="text-xs text-muted">(add a mobile number)</span>}</label>
                <PushRow publicKey={pushPublicKey()} />
              </fieldset>
            </SimpleForm>
          </section>
          <section className="card p-5">
            <h2 className="mb-4 font-bold">Change password</h2>
            <SimpleForm action={changePassword} submit="Update password">
              <div><label className="label">Current password</label><PasswordInput name="current" /></div>
              <div><label className="label">New password</label><PasswordInput name="next" autoComplete="new-password" minLength={8} /></div>
              <div><label className="label">Confirm new password</label><PasswordInput name="confirmNext" autoComplete="new-password" matches="next" /></div>
            </SimpleForm>
          </section>
        </div>
        <div className="space-y-6">
        <section id="signature" className="card scroll-mt-6 p-5 sm:p-6">
          <h2 className="font-bold">My signature</h2>
          <p className="mb-5 text-sm text-muted">Added to requests you submit and approve.</p>
          {user.signatureKey && (
            <div className="mb-6 flex items-center gap-4 rounded-2xl bg-canvas p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fileUrl(user.signatureKey)!} alt="Current signature" className="h-16 max-w-[220px] object-contain" />
              <div className="text-sm">
                <p className="font-semibold">Current signature</p>
                <p className="text-muted">Captured {date(user.signatureAt)}</p>
              </div>
            </div>
          )}
          <SignatureForm action={saveSignature} name={user.name} label={user.signatureKey ? "Replace signature" : "Save signature"} />
        </section>
        <section className="card flex flex-wrap items-center gap-4 p-5 sm:p-6">
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${user.twoStepReady ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-500"}`}><ShieldCheck size={22} /></span>
          <div className="min-w-0 flex-1">
            <h2 className="font-bold">Two-step sign-in {user.twoStepReady && <span className="chip ml-1 bg-emerald-50 !py-0.5 text-emerald-700">On</span>}</h2>
            <p className={`text-sm ${user.twoStepReady && user.backupCodesLeft < 3 ? "font-semibold text-amber-700" : "text-muted"}`}>
              {user.twoStepReady ? `${user.backupCodesLeft} backup ${user.backupCodesLeft === 1 ? "code" : "codes"} left` : "Ask for a code when someone signs in on a new device."}
            </p>
          </div>
          <Link href="/two-step" className="btn-secondary !py-2 text-sm">{user.twoStepReady ? "Change phone or codes" : "Set up"}</Link>
        </section>
        <section className="card p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold">Signed-in devices</h2>
              <p className="text-sm text-muted">Sign out any device you don&apos;t recognise.</p>
            </div>
            {sessions.length > 1 && (
              <form action={revokeOtherSessions}>
                <SubmitButton className="btn-secondary !py-2 text-xs">Sign out others</SubmitButton>
              </form>
            )}
          </div>
          <ul className="divide-y divide-line">
            {sessions.map((s) => {
              const mobile = /mobile|android|iphone|ipad/i.test(s.userAgent ?? "");
              const Icon = mobile ? Smartphone : Monitor;
              const current = s.familyId === user.sessionId;
              return (
                <li key={s.id} className="flex items-center gap-3 py-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600"><Icon size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{describeAgent(s.userAgent)}{current && <span className="chip ml-2 bg-emerald-50 !py-0.5 text-emerald-700">This device</span>}</p>
                    <p className="text-xs text-muted">Last active {ago(s.createdAt)}{s.ip ? ` · ${s.ip}` : ""}</p>
                  </div>
                  {!current && (
                    <form action={revokeSession}>
                      <input type="hidden" name="familyId" value={s.familyId} />
                      <SubmitButton className="btn-ghost !py-1.5 text-xs !text-rose-600">Sign out</SubmitButton>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        </div>
      </div>
    </>
  );
}

function describeAgent(ua: string | null) {
  if (!ua) return "Unknown device";
  const browser = /edg\//i.test(ua) ? "Edge" : /chrome|crios/i.test(ua) ? "Chrome" : /firefox|fxios/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : /curl|node|okhttp|dart/i.test(ua) ? "API client" : "Browser";
  const os = /iphone|ipad/i.test(ua) ? "iOS" : /android/i.test(ua) ? "Android" : /mac os/i.test(ua) ? "macOS" : /windows/i.test(ua) ? "Windows" : /linux/i.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}
