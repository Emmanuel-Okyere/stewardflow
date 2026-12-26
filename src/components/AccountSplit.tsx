"use client";
import { useEffect, useRef, useState } from "react";
import { Plus, X, Check, Split } from "lucide-react";

type Account = { id: string; name: string; details: string | null };
type Row = { key: number; accountId: string; amount: string };

const COLORS = ["#2f6db5", "#2a9d8f", "#b5654a", "#6a5d8a", "#b08a3e", "#4f8a8b"];
let seq = 0;

/**
 * Which account(s) the money came from / went into. Usually one account; "Split across accounts" adds rows.
 * The first row takes whatever the other rows don't cover, until someone types its amount themselves.
 * The form can't be sent until the parts add up exactly to the total.
 */
export function AccountSplit({
  accounts, total, currency, label, initial = [],
}: {
  accounts: Account[];
  total: number;
  currency: string;
  label: string;
  initial?: { accountId: string; amount: number }[];
}) {
  const start: Row[] = initial.length
    ? initial.map((x) => ({ key: ++seq, accountId: x.accountId, amount: String(x.amount) }))
    : [{ key: ++seq, accountId: accounts[0]?.id ?? "", amount: "" }];
  const [rows, setRows] = useState<Row[]>(start);
  // the first row balances automatically until it's edited by hand
  const [autoFirst, setAutoFirst] = useState(initial.length <= 1);
  const check = useRef<HTMLInputElement>(null);
  const fmt = (n: number) => new Intl.NumberFormat("en-GH", { style: "currency", currency }).format(n);
  const num = (v: string) => (v.trim() === "" ? 0 : Number(v.replace(/,/g, "")) || 0);
  const r2 = (n: number) => Math.round(n * 100) / 100;

  const split = rows.length > 1;
  const othersSum = rows.slice(1).reduce((n, r) => n + num(r.amount), 0);
  const amounts = rows.map((r, i) => (i === 0 && (!split || autoFirst) ? r2(Math.max(total - othersSum, 0)) : num(r.amount)));
  const allocated = r2(amounts.reduce((n, a) => n + a, 0));
  const left = r2(total - allocated);
  // every account listed must carry part of the payment
  const emptyRow = split ? rows.findIndex((_, i) => !(amounts[i]! > 0)) : -1;
  const emptyName = emptyRow >= 0 ? accounts.find((a) => a.id === rows[emptyRow]!.accountId)?.name ?? "An account" : "";
  const balanced = Math.abs(left) < 0.01 && emptyRow < 0;

  useEffect(() => {
    check.current?.setCustomValidity(
      balanced ? ""
        : emptyRow >= 0 ? `${emptyName} has no amount. Enter one or remove it`
        : left > 0 ? `${fmt(left)} of the payment still needs an account`
        : `The accounts add up to ${fmt(-left)} more than the total`,
    );
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const used = (except: number) => new Set(rows.filter((r) => r.key !== except).map((r) => r.accountId));
  const free = accounts.filter((a) => !rows.some((r) => r.accountId === a.id));

  const addRow = () => {
    const next = free[0];
    if (!next) return;
    setRows((rs) => [...rs, { key: ++seq, accountId: next.id, amount: "" }]);
  };
  const removeRow = (key: number) =>
    setRows((rs) => {
      const out = rs.filter((r) => r.key !== key);
      if (out.length === 1) setAutoFirst(true); // back to one account: it takes the whole amount
      return out;
    });
  const fillRest = (key: number) => {
    const r = rows.find((x) => x.key === key)!;
    update(key, { amount: String(r2(num(r.amount) + left)) });
  };

  const accountOption = (a: Account) => <option key={a.id} value={a.id}>{a.details ? `${a.name} (${a.details})` : a.name}</option>;

  return (
    <div>
      <div className="flex items-center gap-2">
        <label className="label req !mb-1 flex-1">{label}{split ? " · split across accounts" : ""}</label>
        {!split && accounts.length > 1 && (
          <button type="button" onClick={addRow} className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
            <Split size={13} /> Split across accounts
          </button>
        )}
      </div>

      <div className="space-y-2">
        {rows.map((r, i) => {
          const auto = i === 0 && autoFirst;
          const select = (
            <select
              name="splitAccount"
              value={r.accountId}
              onChange={(e) => update(r.key, { accountId: e.target.value })}
              required
              className="input min-w-0 flex-1 truncate"
              aria-label={`Account ${i + 1}`}
            >
              {accounts.filter((a) => a.id === r.accountId || !used(r.key).has(a.id)).map(accountOption)}
            </select>
          );
          // one account: just the account (it takes the whole amount)
          if (!split) return (
            <div key={r.key}>
              {select}
              <input type="hidden" name="splitAmount" value={String(total)} />
            </div>
          );
          // split: each account is a small block, account on top and its amount underneath
          return (
            <div key={r.key} className="rounded-xl bg-white p-2 ring-1 ring-line" style={{ boxShadow: `inset 3px 0 0 ${COLORS[i % COLORS.length]}` }}>
              <div className="flex items-center gap-1.5 pl-1">
                {select}
                <button type="button" onClick={() => removeRow(r.key)} className="grid h-9 w-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-rose-50 hover:text-rose-600" aria-label="Remove this account">
                  <X size={15} />
                </button>
              </div>
              <div className="relative mt-1.5 pl-1">
                {auto && (
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 rounded-md bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-700">
                    The rest
                  </span>
                )}
                <input
                  name="splitAmount"
                  inputMode="decimal"
                  value={auto ? String(amounts[0]) : r.amount}
                  onChange={(e) => {
                    if (i === 0) setAutoFirst(false);
                    update(r.key, { amount: e.target.value });
                  }}
                  placeholder="Amount"
                  className={`input text-right font-semibold tabular-nums ${auto ? "!bg-brand-50/60 text-brand-700" : ""}`}
                  aria-label={`Amount from account ${i + 1}`}
                />
              </div>
            </div>
          );
        })}
      </div>

      {split && (
        <div className="mt-3 space-y-2">
          {/* meter: each account's share of the total */}
          <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-white ring-1 ring-line" role="img" aria-label={`${fmt(allocated)} of ${fmt(total)} allocated`}>
            {amounts.map((a, i) => a > 0 && (
              <span key={rows[i]!.key} style={{ width: `${Math.min(100, (a / Math.max(total, allocated, 1)) * 100)}%`, background: COLORS[i % COLORS.length] }} className="h-full" />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {emptyRow >= 0 && Math.abs(left) < 0.01 ? (
              <span className="font-semibold text-amber-700">{emptyName} has no amount. Enter one or remove it</span>
            ) : balanced ? (
              <span className="flex items-center gap-1 font-semibold text-emerald-700"><Check size={13} /> Fully allocated · {fmt(total)}</span>
            ) : left > 0 ? (
              <>
                <span className="font-semibold text-amber-700">{fmt(left)} left to allocate</span>
                {!autoFirst && <button type="button" onClick={() => fillRest(rows[rows.length - 1]!.key)} className="font-semibold text-brand-600 hover:underline">Add it to the last account</button>}
              </>
            ) : (
              <span className="font-semibold text-rose-600">{fmt(-left)} more than the total of {fmt(total)}</span>
            )}
            {free.length > 0 && (
              <button type="button" onClick={addRow} className="ml-auto inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline">
                <Plus size={13} /> Another account
              </button>
            )}
          </div>
        </div>
      )}

      {/* blocks sending until the parts add up (the browser shows the message) */}
      <input ref={check} tabIndex={-1} aria-hidden value={balanced ? "ok" : ""} onChange={() => {}} required className="pointer-events-none absolute h-px w-px opacity-0" />
    </div>
  );
}
