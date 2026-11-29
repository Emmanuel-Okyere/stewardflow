import { notFound } from "next/navigation";
import { ArrowDown, ArrowUp, Trash2, Flag, CheckCircle2, Undo2, XCircle, Users, Pencil } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { money } from "@/lib/format";
import { approverKindLabel } from "@/lib/workflow";
import { PageHeader, TypeIcon, TYPE_ICONS } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { deleteStep, moveStep, saveRequestType, saveStep } from "../../actions";

import { SearchSelect } from "@/components/SearchSelect";
export const metadata = { title: "Workflow" };

type Opt = { id: string; name: string; key?: string };

function StepFields({ step, roles, users, label }: {
  step?: { id: string; name: string; approverKind: string; approverRoles: string | null; approverUserId: string | null; actionLabel: string; minAmount: number | null; signsAs: string | null; capturesSettlement: boolean };
  roles: Opt[]; users: Opt[]; label: string;
}) {
  const chosen = (step?.approverRoles ?? "").split(",");
  return (
    <>
      {step && <input type="hidden" name="id" value={step.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Step name</label><input name="name" defaultValue={step?.name} required className="input" placeholder="e.g. Treasurer approval" /></div>
        <div><label className="label">Button label</label><input name="actionLabel" defaultValue={step?.actionLabel ?? "Approve"} className="input" placeholder="Approve / Confirm receipt" /></div>
      </div>
      <div>
        <label className="label">Who approves</label>
        <select name="approverKind" defaultValue={step?.approverKind ?? "LINE_MANAGER"} className="input">
          {["LINE_MANAGER", "DEPARTMENT_ELDER", "DEPARTMENT_HEAD", "ROLES", "USER"].map((k) => <option key={k} value={k}>{approverKindLabel(k, label)}</option>)}
        </select>
      </div>
      <fieldset>
        <legend className="label">Roles (when “Anyone holding a role”)</legend>
        <div className="flex flex-wrap gap-1.5">
          {roles.map((r) => (
            <label key={r.id} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
              <input type="checkbox" name="approverRoles" value={r.key} defaultChecked={chosen.includes(r.key!)} className="h-3 w-3 accent-brand-600" /> {r.name}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Person (when “A specific person”)</label>
          <SearchSelect name="approverUserId" defaultValue={step?.approverUserId ?? ""} className="input"><option value="">—</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</SearchSelect>
        </div>
        <div><label className="label">Only when amount ≥</label><input name="minAmount" type="number" step="0.01" min="0" defaultValue={step?.minAmount ?? ""} className="input" placeholder="Always" /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Signs on forms as</label>
          <select name="signsAs" defaultValue={step?.signsAs ?? ""} className="input">
            <option value="">Not printed</option>
            <option value="ELDER">Elder in Charge</option>
            <option value="PASTOR">Church Pastor</option>
            <option value="TREASURER">Treasurer</option>
          </select>
        </div>
        <label className="flex items-center gap-2 self-end rounded-xl border border-line px-3 py-2.5 text-sm">
          <input type="checkbox" name="capturesSettlement" defaultChecked={step?.capturesSettlement} className="accent-brand-600" />
          Collect payment / receipt details
        </label>
      </div>
    </>
  );
}

export default async function WorkflowEditor({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const org = await requireOrg();
  const { id } = await params;
  const t = await db.requestType.findUnique({ where: { id }, include: { steps: { orderBy: { order: "asc" } }, creators: true } });
  if (!t) notFound();
  const [roles, users] = await Promise.all([
    db.role.findMany({ orderBy: { name: "asc" } }),
    db.user.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const describe = (s: (typeof t.steps)[number]) =>
    s.approverKind === "ROLES"
      ? (s.approverRoles ?? "").split(",").map((k) => roles.find((r) => r.key === k)?.name ?? k).join(" or ")
      : s.approverKind === "USER"
        ? users.find((u) => u.id === s.approverUserId)?.name ?? "Specific person"
        : approverKindLabel(s.approverKind, org.lineManagerLabel);

  return (
    <>
      <PageHeader title={t.name} subtitle="Changes apply to new requests only" back={{ href: "/admin/workflows", label: "Workflows" }} />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        {/* Visual flow */}
        <section className="card bg-[radial-gradient(circle,#e2e8f0_1px,transparent_1px)] [background-size:18px_18px] p-4 sm:p-8">
          <div className="mx-auto flex max-w-md flex-col items-center">
            <Node color="#1f4e8c" icon={<TypeIcon name={t.icon} color="#ffffff" size="sm" />} kicker="Form" title={`${t.name} raised`} sub="Signed by the requester" />
            {t.steps.map((s, i) => (
              <div key={s.id} className="flex w-full flex-col items-center">
                <Arrow />
                <details className="group w-full">
                  <summary className="list-none">
                    <div className="card flex cursor-pointer items-center gap-3 border-l-4 p-3.5 transition hover:shadow-lg" style={{ borderLeftColor: t.color }}>
                      <span className="brand-gradient grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-bold text-white">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">{s.name}</p>
                        <p className="flex items-center gap-1 truncate text-xs text-muted"><Users size={12} /> {describe(s)}</p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <span className="chip bg-emerald-50 !py-0.5 text-[10px] text-emerald-700">{s.actionLabel}</span>
                          {s.minAmount != null && <span className="chip bg-amber-50 !py-0.5 text-[10px] text-amber-700">if ≥ {money(s.minAmount, org.currency)}</span>}
                          {s.capturesSettlement && <span className="chip bg-sky-50 !py-0.5 text-[10px] text-sky-700">{t.category === "INCOME" ? "receipt details" : "payment details"}</span>}
                          {s.signsAs && <span className="chip bg-slate-100 !py-0.5 text-[10px] text-slate-600">signs as {s.signsAs === "ELDER" ? "Elder in Charge" : s.signsAs === "PASTOR" ? "Church Pastor" : "Treasurer"}</span>}
                        </div>
                      </div>
                      <Pencil size={15} className="text-muted group-open:text-brand-600" />
                    </div>
                  </summary>
                  <div className="card mt-2 space-y-3 p-4">
                    <ActionForm action={saveStep} submit="Save step" className="space-y-3">
                      <input type="hidden" name="requestTypeId" value={t.id} />
                      <StepFields step={s} roles={roles} users={users} label={org.lineManagerLabel} />
                    </ActionForm>
                    <div className="flex gap-2 border-t border-line pt-3">
                      {i > 0 && <form action={moveStep}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="dir" value="up" /><SubmitButton className="btn-ghost !py-1.5 text-xs"><ArrowUp size={14} /> Up</SubmitButton></form>}
                      {i < t.steps.length - 1 && <form action={moveStep}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="dir" value="down" /><SubmitButton className="btn-ghost !py-1.5 text-xs"><ArrowDown size={14} /> Down</SubmitButton></form>}
                      <form action={deleteStep} className="ml-auto"><input type="hidden" name="id" value={s.id} /><SubmitButton className="btn-ghost !py-1.5 text-xs !text-rose-600" confirm="Delete this step?"><Trash2 size={14} /> Delete</SubmitButton></form>
                    </div>
                  </div>
                </details>
              </div>
            ))}
            <Arrow />
            <div className="grid w-full grid-cols-3 gap-2 text-center text-[11px] font-semibold">
              <span className="rounded-full bg-emerald-500 px-2 py-1.5 text-white"><CheckCircle2 size={12} className="mr-1 inline" />Approve → next</span>
              <span className="rounded-full bg-sky-500 px-2 py-1.5 text-white"><Undo2 size={12} className="mr-1 inline" />Return → edit</span>
              <span className="rounded-full bg-rose-500 px-2 py-1.5 text-white"><XCircle size={12} className="mr-1 inline" />Decline → end</span>
            </div>
            <Arrow />
            <Node color="#2a9d8f" icon={<Flag size={16} className="text-white" />} kicker="End" title="Fully approved" sub="Requester notified" />
          </div>
        </section>

        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-4 font-bold">Add a step</h2>
            <ActionForm action={saveStep} submit="Add step" className="space-y-3">
              <input type="hidden" name="requestTypeId" value={t.id} />
              <StepFields roles={roles} users={users} label={org.lineManagerLabel} />
            </ActionForm>
          </section>
          <section className="card p-5">
            <h2 className="mb-4 font-bold">Settings</h2>
            <ActionForm action={saveRequestType} submit="Save settings" className="space-y-3">
              <input type="hidden" name="id" value={t.id} />
              <div><label className="label">Name</label><input name="name" defaultValue={t.name} required className="input" /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="label">Prefix</label><input name="prefix" defaultValue={t.prefix} required maxLength={5} className="input uppercase" /></div>
                <div><label className="label">Category</label><select name="category" defaultValue={t.category} className="input"><option value="EXPENSE">Expense</option><option value="INCOME">Income</option><option value="GENERAL">General</option></select></div>
              </div>
              <div className="grid grid-cols-[1fr_64px] gap-2">
                <div><label className="label">Icon</label><select name="icon" defaultValue={t.icon} className="input">{Object.keys(TYPE_ICONS).map((k) => <option key={k}>{k}</option>)}</select></div>
                <div><label className="label">Colour</label><input name="color" type="color" defaultValue={t.color} className="input !h-[42px] !p-1" /></div>
              </div>
              <div><label className="label">Description</label><textarea name="description" defaultValue={t.description ?? ""} rows={2} className="input" /></div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                {[["hasAmount", "Has amount", t.hasAmount], ["hasLineItems", "Line items", t.hasLineItems], ...(t.category === "INCOME" ? [["requirePayee", "Source required", t.requirePayee]] : []), ["requireAttachment", "Attachment required", t.requireAttachment], ["notifyElderOnComplete", `Notify ${org.lineManagerLabel} when done`, t.notifyElderOnComplete], ["isActive", "Active", t.isActive]].map(([n, l, v]) => (
                  <label key={n as string} className="flex items-center gap-2"><input type="checkbox" name={n as string} defaultChecked={v as boolean} className="accent-brand-600" /> {l as string}</label>
                ))}
              </div>
              <fieldset>
                <legend className="label">Who can raise it</legend>
                <p className="mb-2 text-xs text-muted">Leave empty to allow everyone.</p>
                <div className="flex flex-wrap gap-1.5">
                  {roles.map((r) => (
                    <label key={r.id} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
                      <input type="checkbox" name="creators" value={r.id} defaultChecked={t.creators.some((c) => c.roleId === r.id)} className="h-3 w-3 accent-brand-600" /> {r.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            </ActionForm>
          </section>
        </div>
      </div>
    </>
  );
}

function Arrow() {
  return <div className="flex h-8 flex-col items-center"><div className="w-0.5 flex-1 bg-brand-200" /><div className="h-0 w-0 border-x-[5px] border-t-[6px] border-x-transparent border-t-brand-200" /></div>;
}

function Node({ color, icon, kicker, title, sub }: { color: string; icon: React.ReactNode; kicker: string; title: string; sub: string }) {
  return (
    <div className="card flex w-full items-center gap-3 p-3.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl [&>span]:!bg-transparent" style={{ background: color }}>{icon}</span>
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-wider text-muted">{kicker}</p>
        <p className="truncate text-sm font-bold">{title}</p>
        <p className="truncate text-xs text-muted">{sub}</p>
      </div>
    </div>
  );
}
