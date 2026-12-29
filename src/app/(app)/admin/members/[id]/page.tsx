import { notFound } from "next/navigation";
import { Mail, Link2, ArrowRightLeft, X, Plus } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { appUrl } from "@/lib/mail";
import { displayPhone } from "@/lib/phone";
import { fileUrl } from "@/lib/storage";
import { date, POSITIONS, positionLabel } from "@/lib/format";
import { Avatar, Flash, PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { SignatureForm } from "@/components/SignatureForm";
import { SubmitButton } from "@/components/SubmitButton";
import { addMembership, captureSignatureFor, endMembership, moveMembership, resendInvite, updateMember } from "../../actions";

import { SignInCard } from "./SignInCard";
import { SearchSelect } from "@/components/SearchSelect";
export const metadata = { title: "Member" };

export default async function Member({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const admin = await requireAdmin();
  const org = await requireOrg();
  const { id } = await params;
  const { created } = await searchParams;
  const u = await db.user.findUnique({
    where: { id },
    include: {
      roles: true,
      memberships: { include: { department: true }, orderBy: [{ isActive: "desc" }, { startDate: "desc" }] },
      eldersOf: true,
      reports: true,
    },
  });
  if (!u) notFound();
  const [roles, depts, leaders] = await Promise.all([
    db.role.findMany({ orderBy: { name: "asc" } }),
    db.department.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    db.user.findMany({ where: { isActive: true, id: { not: u.id } }, orderBy: { name: "asc" } }),
  ]);
  const active = u.memberships.filter((m) => m.isActive);
  const history = u.memberships.filter((m) => !m.isActive && !m.incoming);
  const inviteLink = u.inviteToken ? appUrl(`/onboard/${u.inviteToken}`) : null;

  return (
    <>
      <PageHeader
        title={`${u.title ? `${u.title} ` : ""}${u.name}`}
        subtitle={u.email}
        back={{ href: "/admin/members", label: "Members" }}
      />
      {created && <Flash ok="Member added. Capture their signature below or share the invite link." />}

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <section className="card p-5 sm:p-6">
            <h2 className="mb-4 font-bold">Details & roles</h2>
            <ActionForm action={updateMember} submit="Save changes">
              <input type="hidden" name="id" value={u.id} />
              <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
                <div><label className="label">Title</label><input name="title" defaultValue={u.title ?? ""} className="input" /></div>
                <div><label className="label">Full name</label><input name="name" defaultValue={u.name} required className="input" /></div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div><label className="label">Email</label><input name="email" type="email" defaultValue={u.email} required className="input" /></div>
                <div><label className="label">Phone</label><input name="phone" type="tel" defaultValue={displayPhone(u.phone)} className="input" placeholder="024 412 3456" /></div>
              </div>
              <div>
                <label className="label">{org.lineManagerLabel} (personal override)</label>
                <SearchSelect name="reportsToId" defaultValue={u.reportsToId ?? ""} className="input">
                  <option value="">Use the department&apos;s {org.lineManagerLabel}</option>
                  {leaders.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </SearchSelect>
              </div>
              <fieldset>
                <legend className="label">Roles</legend>
                <div className="flex flex-wrap gap-2">
                  {roles.map((r) => (
                    <label key={r.id} className="flex cursor-pointer items-center gap-2 rounded-full border border-line px-3 py-1.5 text-sm has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
                      <input type="checkbox" name="roles" value={r.id} defaultChecked={u.roles.some((x) => x.roleId === r.id)} className="h-3.5 w-3.5 accent-brand-600" />
                      {r.name}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="flex items-center gap-2.5 text-sm font-medium">
                <input type="checkbox" name="isActive" defaultChecked={u.isActive} className="h-4 w-4 accent-brand-600" /> Active
              </label>
            </ActionForm>
          </section>

          <section className="card p-5 sm:p-6">
            <h2 className="mb-1 font-bold">Departments</h2>
            <ul className="space-y-3">
              {active.map((m) => (
                <li key={m.id} className="rounded-xl border border-line p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: m.department.color }} />
                    <span className="font-semibold">{m.department.name}</span>
                    <span className="chip bg-brand-50 text-brand-700">{positionLabel[m.position]}</span>
                    <span className="text-xs text-muted">since {date(m.startDate)}</span>
                    <form action={endMembership} className="ml-auto">
                      <input type="hidden" name="id" value={m.id} />
                      <SubmitButton className="btn-ghost !px-2 !py-1 text-xs !text-rose-600" confirm="End this membership?"><X size={14} /> End</SubmitButton>
                    </form>
                  </div>
                  <form action={moveMembership} className="mt-3 flex flex-wrap gap-2">
                    <input type="hidden" name="id" value={m.id} />
                    <div className="min-w-0 flex-1 basis-56"><SearchSelect name="toDepartmentId" className="input !py-2" required defaultValue="">
                      <option value="" disabled>Move to…</option>
                      {depts.filter((d) => d.id !== m.departmentId).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </SearchSelect></div>
                    <select name="position" defaultValue={m.position} className="input !w-auto !py-2">
                      {POSITIONS.map((p) => <option key={p} value={p}>{positionLabel[p]}</option>)}
                    </select>
                    <SubmitButton className="btn-secondary !py-2" confirm="Move this member to the chosen department?"><ArrowRightLeft size={15} /> Move</SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
            <form action={addMembership} className="mt-4 flex flex-wrap gap-2 rounded-xl bg-canvas p-3">
              <input type="hidden" name="userId" value={u.id} />
              <div className="min-w-0 flex-1 basis-56"><SearchSelect name="departmentId" required className="input !py-2" defaultValue="">
                <option value="" disabled>Add to department…</option>
                {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </SearchSelect></div>
              <select name="position" className="input !w-auto !py-2">{POSITIONS.map((p) => <option key={p} value={p}>{positionLabel[p]}</option>)}</select>
              <SubmitButton className="btn-secondary !py-2" confirm="Add this member to the department?"><Plus size={15} /> Add</SubmitButton>
            </form>
            {history.length > 0 && (
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer font-semibold text-muted">Past terms ({history.length})</summary>
                <ul className="mt-2 space-y-1 text-muted">
                  {history.map((m) => (
                    <li key={m.id}>{m.department.name} · {positionLabel[m.position]} · {date(m.startDate)} – {date(m.endDate)}</li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="card p-5 text-center">
            <div className="flex justify-center"><Avatar name={u.name} size={64} /></div>
            <p className="mt-2 font-bold">{u.name}</p>
            <p className="text-xs text-muted">Last sign-in {date(u.lastLoginAt, true)}</p>
            {u.eldersOf.length > 0 && <p className="mt-3 text-xs text-muted">{org.lineManagerLabel} of <b className="text-ink">{u.eldersOf.map((d) => d.name).join(", ")}</b></p>}
            {u.reports.length > 0 && <p className="mt-1 text-xs text-muted">{u.reports.length === 1 ? "1 member reports" : `${u.reports.length} members report`} directly to them</p>}
            {!u.passwordHash && (
              <div className="mt-4 space-y-2 rounded-xl bg-amber-50 p-3 text-left text-xs text-amber-900">
                <p className="font-bold">Invitation pending</p>
                {inviteLink && (
                  <p className="flex items-start gap-1.5 break-all"><Link2 size={13} className="mt-0.5 shrink-0" /> {inviteLink}</p>
                )}
                <form action={resendInvite}>
                  <input type="hidden" name="id" value={u.id} />
                  <SubmitButton className="btn-secondary w-full !py-2 text-xs" confirm={inviteLink ? "Send the invitation again?" : "Send an invitation to this member?"}><Mail size={14} /> {inviteLink ? "Resend invitation" : "Send invitation"}</SubmitButton>
                </form>
              </div>
            )}
          </section>
          {u.isActive && <SignInCard id={u.id} name={u.name} self={u.id === admin.id} hasPassword={!!u.passwordHash} temp={u.tempPasswordUntil ? date(u.tempPasswordUntil, true) : null} twoStep={u.twoStep} ready={!!u.totpSecret} />}
          <section className="card p-5">
            <h2 className="font-bold">Signature</h2>
            <p className="mb-4 text-xs text-muted">Capture it here if they&apos;re with you.</p>
            {u.signatureKey && (
              <div className="mb-4 rounded-xl bg-canvas p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileUrl(u.signatureKey)!} alt="Signature" className="mx-auto h-16 object-contain" />
                <p className="mt-1 text-center text-[11px] text-muted">Captured {date(u.signatureAt)}</p>
              </div>
            )}
            <SignatureForm action={captureSignatureFor} name={u.name} hidden={{ userId: u.id }} label={u.signatureKey ? "Replace signature" : "Save signature"} />
          </section>
        </aside>
      </div>
    </>
  );
}
