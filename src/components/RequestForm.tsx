"use client";
import { StickyForm } from "@/components/StickyForm";
import { useActionState, useMemo, useState } from "react";
import { Plus, Trash2, Paperclip, Send, Save, Info } from "lucide-react";
import { saveRequest } from "@/app/(app)/requests/actions";
import { Flash, TypeIcon } from "./ui";
import { SubmitButton } from "./SubmitButton";
import { shrinkImage } from "@/lib/shrink-image";

import { BudgetCheck, type BudgetPosition } from "@/components/BudgetCheck";
import { SearchSelect } from "@/components/SearchSelect";
import { TitleInput, type TitleOption } from "@/components/TitleInput";
type Item = { description: string; quantity: string; unitPrice: string };
type TypeInfo = {
  id: string; name: string; icon: string; color: string; description: string | null; category: string;
  hasAmount: boolean; hasLineItems: boolean; requirePayee: boolean; requireAttachment: boolean;
  steps: { name: string; who: string; minAmount: number | null }[];
};

export function RequestForm({
  type, departments, everyDepartment = [], people = [], me = "", currency, initial, preset, existingAttachments = 0, budgets, maxFileMb = 8, maxTotalMb = 12, titleOptions,
}: {
  /** members who can be paid, and the person filling the form (the default) */
  people?: { id: string; name: string; deptIds?: string[] }[];
  titleOptions?: TitleOption[];
  me?: string;
  maxFileMb?: number;
  maxTotalMb?: number;
  /** expense: where each department stands against its budget this year */
  budgets?: { year: number; positions: Record<string, BudgetPosition> };
  type: TypeInfo;
  departments: { id: string; name: string; spendsForOthers?: boolean }[];
  /** every department, for "Spent for" */
  everyDepartment?: { id: string; name: string }[];
  currency: string;
  existingAttachments?: number;
  /** pre-filled values for a new request, e.g. a District or Conference payment raised from the Accounts page */
  preset?: { departmentId?: string; title?: string; amount?: number; remitFor?: string; description?: string };
  initial?: {
    id: string; title: string; description: string | null; departmentId: string; forDepartmentId?: string | null; remitFor?: string | null; payee: string | null;
    neededBy: string | null; amount: number; items: Item[]; expenseNature?: string | null;
  };
}) {
  const [state, action] = useActionState(saveRequest, null);
  const [items, setItems] = useState<Item[]>(
    initial?.items.length ? initial.items
      : [{ description: preset?.title ?? "", quantity: "1", unitPrice: preset?.amount ? preset.amount.toFixed(2) : "" }],
  );
  const [amount, setAmount] = useState(String(initial?.amount || preset?.amount || ""));
  const [files, setFiles] = useState<{ name: string; size: number; tooBig: boolean }[]>([]);
  const [deptId, setDeptId] = useState(initial?.departmentId ?? (preset?.departmentId && departments.some((d) => d.id === preset.departmentId) ? preset.departmentId : departments[0]?.id ?? ""));
  const [forDeptId, setForDeptId] = useState(initial?.forDepartmentId ?? "");
  const [remitFor, setRemitFor] = useState(initial?.remitFor ?? preset?.remitFor ?? ""); // "district:2027-01"
  // the last 12 months, newest first, for paying District or Conference
  const remitMonths = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 13 }, (_, i) => {
      const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() - i, 1));
      return { v: d.toISOString().slice(0, 7), l: d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) };
    });
  }, []);
  const [broughtBy, setBroughtBy] = useState(initial?.payee ?? me);
  const [shrinking, setShrinking] = useState(false);

  /** Shrink photos before upload, then put the smaller files back into the input */
  async function pickFiles(input: HTMLInputElement) {
    const picked = [...(input.files ?? [])];
    if (!picked.length) return setFiles([]);
    setShrinking(true);
    const ready = await Promise.all(picked.map((f) => shrinkImage(f)));
    const dt = new DataTransfer();
    ready.forEach((f) => dt.items.add(f));
    input.files = dt.files;
    setFiles(ready.map((f) => ({ name: f.name, size: f.size, tooBig: f.size > maxFileMb * 1024 * 1024 })));
    setShrinking(false);
  }

  // "1,250.50" → 1250.5; on leaving a box the figure is shown with commas
  const num = (v: string) => Number(String(v).replace(/[,\s]/g, "")) || 0;
  const pretty = (v: string) => {
    const t = String(v).replace(/[,\s]/g, "");
    if (!t || !/^\d*\.?\d*$/.test(t)) return v;
    const [whole, dec] = t.split(".");
    return Number(whole || 0).toLocaleString("en-US") + (dec !== undefined ? `.${dec.slice(0, 2).padEnd(2, "0")}` : "");
  };
  const total = useMemo(
    () => (type.hasLineItems ? items.reduce((s, i) => s + num(i.quantity) * num(i.unitPrice), 0) : num(amount)),
    [items, amount, type.hasLineItems],
  );
  const fmt = (n: number) => new Intl.NumberFormat("en-GH", { style: "currency", currency }).format(n);
  const update = (i: number, k: keyof Item, v: string) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  // A line must be complete once anything is typed in it; blank extra lines are ignored, but there must be one
  const typedIn = (it: Item) => !!(it.description.trim() || it.unitPrice.trim());
  const needed = (it: Item, i: number) => typedIn(it) || (i === 0 && !items.some(typedIn));
  const income = type.category === "INCOME";
  // e.g. Administration: its expenses must say which department they're for
  const spendsFor = type.category === "EXPENSE" ? departments.find((d) => d.id === deptId && d.spendsForOthers) : undefined;
  const expense = type.category === "EXPENSE";
  const budgetFor = !expense || (spendsFor && remitFor) ? "" : spendsFor ? forDeptId : deptId;
  const budgetName = [...departments, ...everyDepartment].find((d) => d.id === budgetFor)?.name;
  const position = budgets?.positions[budgetFor];

  return (
    <StickyForm action={action} className="grid gap-6 xl:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <Flash error={state?.error} />
        <input type="hidden" name="typeId" value={type.id} />
        {initial && <input type="hidden" name="id" value={initial.id} />}
        <input type="hidden" name="items" value={JSON.stringify(items)} />

        <section className="card space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
            <div>
              <label className="label">Title</label>
              <TitleInput options={titleOptions ?? []} departmentId={deptId} defaultValue={initial?.title ?? preset?.title}
                placeholder={income ? "Start typing, e.g. Youth Day harvest proceeds" : "Start typing, e.g. Sound equipment for youth programme"} />
            </div>
            <div>
              <label className="label">Department</label>
              <SearchSelect name="departmentId" required value={deptId} onChange={setDeptId} className="input">
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </SearchSelect>
            </div>
          </div>
          {spendsFor && (
            <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/50 p-3">
              <div className="sm:flex sm:items-center sm:gap-4">
                <div className="mb-2 sm:mb-0 sm:w-56">
                  <label className="label !mb-0.5">District or Conference?</label>
                  <p className="text-xs text-muted">Choose the month if this pays their share.</p>
                </div>
                <div className="flex-1">
                  <select name="remitFor" value={remitFor} onChange={(e) => setRemitFor(e.target.value)} className="input">
                    <option value="">No, it&apos;s spending for a department</option>
                    {(["District", "Conference"] as const).map((b) => (
                      <optgroup key={b} label={b}>
                        {remitMonths.map((m) => <option key={m.v} value={`${b.toLowerCase()}:${m.v}`}>Pays {b} for {m.l}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </div>
              </div>
              {remitFor ? (
                <p className="rounded-lg bg-white px-3 py-2 text-xs text-brand-800 ring-1 ring-brand-200">
                  Once approved and the payment is recorded, {remitMonths.find((m) => m.v === remitFor.split(":")[1])?.l ?? "that month"} is marked as paid to {remitFor.startsWith("conference") ? "Conference" : "District"} on the Accounts page.
                </p>
              ) : (
                <div className="sm:flex sm:items-center sm:gap-4">
                  <div className="mb-2 sm:mb-0 sm:w-56">
                    <label className="label req !mb-0.5">Spent for</label>
                    <p className="text-xs text-muted">Which department is {spendsFor.name} spending for?</p>
                  </div>
                  <div className="flex-1">
                    <SearchSelect name="forDepartmentId" required value={forDeptId} onChange={setForDeptId} className="input">
                      <option value="">Choose the department…</option>
                      {everyDepartment.filter((d) => d.id !== deptId).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </SearchSelect>
                  </div>
                </div>
              )}
            </div>
          )}
          {!expense && (
            <div>
              <label className="label">Details</label>
              <textarea name="description" rows={4} defaultValue={initial?.description ?? preset?.description ?? ""} className="input" placeholder="What is this for?" />
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {income && people.length > 0 ? (
              <div>
                <label className="label">Brought in by</label>
                {/* the person bringing the money: you, or someone in the selected department */}
                <SearchSelect name="payee" value={broughtBy} onChange={setBroughtBy} className="input">
                  {people
                    .filter((p) => p.name === me || p.name === broughtBy || p.deptIds?.includes(deptId))
                    .sort((a, b) => (a.name === me ? -1 : b.name === me ? 1 : a.name.localeCompare(b.name)))
                    .map((p) => <option key={p.id} value={p.name}>{p.name === me ? `${p.name} (me)` : p.name}</option>)}
                  {broughtBy && !people.some((p) => p.name === broughtBy) && <option value={broughtBy}>{broughtBy}</option>}
                </SearchSelect>
              </div>
            ) : expense && people.length > 0 ? (
              <div>
                <label className="label">Pay to</label>
                <SearchSelect name="payee" defaultValue={initial?.payee ?? me} className="input">
                  {people.map((p) => <option key={p.id} value={p.name}>{p.name === me ? `${p.name} (me)` : p.name}</option>)}
                </SearchSelect>
              </div>
            ) : null}
            <div>
              <label className="label">{income ? "Date received" : "Needed by"}</label>
              <input name="neededBy" type="date" defaultValue={initial?.neededBy ?? ""} max={income ? new Date().toISOString().slice(0, 10) : undefined} className="input" />
            </div>
          </div>
          {expense && (
            <fieldset>
              <legend className="label">Status</legend>
              <div className="flex gap-2">
                {[["OFFICIAL", "Official"], ["PERSONAL", "Personal"]].map(([v, l]) => (
                  <label key={v} className="flex flex-1 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm font-medium has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
                    <input type="radio" name="expenseNature" value={v} defaultChecked={(initial?.expenseNature ?? "OFFICIAL") === v} className="accent-brand-600" />
                    {l}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </section>

        {type.hasLineItems ? (
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <h2 className="font-bold">{income ? "Income breakdown" : "Items"}</h2>
              <button type="button" className="btn-ghost !py-1.5" onClick={() => setItems((x) => [...x, { description: "", quantity: "1", unitPrice: "" }])}>
                <Plus size={16} /> Add line
              </button>
            </div>
            <div className="divide-y divide-line">
              <div className="hidden grid-cols-[1fr_90px_130px_120px_40px] gap-2 px-5 py-2 text-[11px] font-bold uppercase tracking-wider text-muted sm:grid">
                <span className="req">Description</span><span className="req">Qty</span><span className="req text-right">Unit price</span><span className="text-right">Total</span><span />
              </div>
              {items.map((it, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_40px] items-end gap-2 px-4 py-3 sm:grid-cols-[1fr_90px_130px_120px_40px] sm:px-5">
                  <label className="col-span-3 sm:col-span-1"><span className="label req sm:hidden">Description</span><input className="input" aria-label="Description" required={needed(it, i)} value={it.description} onChange={(e) => update(i, "description", e.target.value)} /></label>
                  <label><span className="label req sm:hidden">Qty</span><input className="input" inputMode="decimal" aria-label="Quantity" required={needed(it, i)} value={it.quantity} onChange={(e) => update(i, "quantity", e.target.value)} /></label>
                  <label><span className="label req sm:hidden">Unit price</span><input className="input text-right tabular-nums" inputMode="decimal" aria-label="Unit price" placeholder="0.00" required={needed(it, i)} value={it.unitPrice} onChange={(e) => update(i, "unitPrice", e.target.value.replace(/[^\d.,\s]/g, ""))} onBlur={(e) => update(i, "unitPrice", pretty(e.target.value))} /></label>
                  <span className="hidden self-center text-right text-sm font-bold tabular-nums sm:block">
                    {fmt(num(it.quantity) * num(it.unitPrice))}
                  </span>
                  <button type="button" aria-label="Remove line" className="grid h-[42px] place-items-center rounded-lg text-muted hover:bg-rose-50 hover:text-rose-600" onClick={() => setItems((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : x))}>
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between bg-brand-50/60 px-5 py-3.5">
              <span className="text-sm font-semibold text-muted">Total</span>
              <span className="text-lg font-extrabold tabular-nums">{fmt(total)}</span>
            </div>
          </section>
        ) : type.hasAmount ? (
          <section className="card p-5">
            <label className="label">Amount ({currency})</label>
            <input name="amount" required inputMode="decimal" className="input text-lg font-bold tabular-nums" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,\s]/g, ""))} onBlur={(e) => setAmount(pretty(e.target.value))} />
          </section>
        ) : null}

        <section className="card p-5">
          <label className={`label ${type.requireAttachment ? "req" : ""}`}>Supporting documents</label>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50/30 px-4 py-8 text-center hover:bg-brand-50">
            <Paperclip className="text-brand-500" />
            <span className="text-sm font-semibold">Attach receipts, quotes or photos</span>
            <input name="files" type="file" multiple className="hidden" accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv" onChange={(e) => pickFiles(e.currentTarget)} />
          </label>
          {shrinking && <p className="mt-2 text-sm text-muted">Preparing photos…</p>}
          {!shrinking && files.reduce((s, f) => s + f.size, 0) > maxTotalMb * 1024 * 1024 && (
            <p className="mt-2 text-sm font-medium text-rose-600">
              These files add up to more than {maxTotalMb} MB. Attach some now and the rest after saving.
            </p>
          )}
          {!shrinking && files.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {files.map((f) => (
                <li key={f.name} className={f.tooBig ? "font-medium text-rose-600" : "text-muted"}>
                  {f.name} · {f.size < 1024 * 1024 ? `${Math.max(1, Math.round(f.size / 1024))} KB` : `${(f.size / 1024 / 1024).toFixed(1)} MB`}
                  {f.tooBig && ` – too large (max ${maxFileMb} MB)`}
                </li>
              ))}
            </ul>
          )}
          {existingAttachments > 0 && <p className="mt-2 text-xs text-muted">{existingAttachments === 1 ? "1 file" : `${existingAttachments} files`} already attached</p>}
        </section>

        {expense && (
          <section className="card p-5">
            <label className="label" htmlFor="special-instruction">Special instruction (optional)</label>
            <textarea id="special-instruction" name="description" rows={3} defaultValue={initial?.description ?? preset?.description ?? ""} className="input" placeholder="Anything the approvers or treasurer should know" />
          </section>
        )}
      </div>

      <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
        {position && budgetName && <BudgetCheck department={budgetName} year={budgets!.year} position={position} amount={total} currency={currency} />}
        <div className="card p-5">
          <div className="flex items-center gap-3">
            <TypeIcon name={type.icon} color={type.color} />
            <div>
              <p className="font-bold">{type.name}</p>
              <p className="text-xs text-muted">{type.description}</p>
            </div>
          </div>
          {type.hasAmount && (
            <div className="mt-5 rounded-xl bg-brand-50/60 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Total</p>
              <p className="text-2xl font-extrabold tabular-nums">{fmt(total)}</p>
            </div>
          )}
          <p className="mb-2 mt-5 text-xs font-bold uppercase tracking-wider text-muted">Approval route</p>
          <ol className="space-y-2.5">
            {type.steps.map((s, i) => {
              const skipped = s.minAmount != null && total < s.minAmount;
              return (
                <li key={i} className={`flex gap-2.5 text-sm ${skipped ? "opacity-40" : ""}`}>
                  <span className="brand-gradient grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold text-white">{i + 1}</span>
                  <span>
                    <span className="font-semibold">{s.name}</span>
                    <span className="block text-xs text-muted">
                      {s.who}
                      {s.minAmount != null && ` · from ${fmt(s.minAmount)}`}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 flex gap-2 rounded-lg bg-sky-50 p-2.5 text-xs text-sky-800">
            <Info size={14} className="mt-0.5 shrink-0" /> Your signature is added when you submit.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <SubmitButton name="intent" value="submit" className="btn-primary w-full !py-3" confirm="Submit this request for approval?">
            <Send size={16} /> {initial ? "Save & resubmit" : "Submit for approval"}
          </SubmitButton>
          <SubmitButton name="intent" value="draft" className="btn-secondary w-full" noValidate confirm="Save this request as a draft?">
            <Save size={16} /> Save as draft
          </SubmitButton>
        </div>
      </aside>
    </StickyForm>
  );
}
