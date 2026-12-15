/** Offering split maths, shared by the server and the weekly entry screen */

export type Pcts = { localPct: number; conferencePct: number; districtPct: number };
export type Shares = { local: number; conference: number; district: number };

export const r2 = (n: number) => Math.round(n * 100) / 100;

/** Split an amount by percentages, to the pesewa, so the three parts always add up to the amount */
export function splitAmount(amount: number, p: Pcts): Shares {
  const conference = r2((amount * p.conferencePct) / 100);
  const district = r2((amount * p.districtPct) / 100);
  const local = r2(amount - conference - district);
  return { local: p.localPct === 0 && Math.abs(local) < 0.011 ? 0 : local, conference, district };
}

export const addShares = (a: Shares, b: Shares): Shares => ({
  local: r2(a.local + b.local), conference: r2(a.conference + b.conference), district: r2(a.district + b.district),
});
export const ZERO: Shares = { local: 0, conference: 0, district: 0 };

/**
 * Amounts can be typed the way the count sheet works them out: "7386.5+20", "4,765.50 - 20", "12*50".
 * Only numbers with + - * are accepted; anything else is refused. Returns null when it isn't a valid amount.
 */
export function evalAmount(input: string): number | null {
  const s = input.replace(/,/g, "").replace(/\s+/g, "");
  if (!s) return null;
  if (!/^[\d.+\-*]+$/.test(s)) return null;
  const terms = s.match(/[+-]?[^+-]+/g);
  if (!terms) return null;
  let total = 0;
  for (const t of terms) {
    const sign = t.startsWith("-") ? -1 : 1;
    const body = t.replace(/^[+-]/, "");
    let prod = 1;
    for (const f of body.split("*")) {
      if (!/^\d*\.?\d+$|^\d+\.$/.test(f)) return null;
      prod *= Number(f);
    }
    total += sign * prod;
  }
  return Number.isFinite(total) ? r2(total) : null;
}

