"use client";
import { useEffect, useRef } from "react";

/**
 * From / To boxes for a LiveFilterForm. They follow the period buttons beside them, but are left alone
 * while someone is typing in them, so a half-typed year isn't wiped.
 */
export function DateRangeFields({ from, to, className = "" }: { from: string; to: string; className?: string }) {
  const a = useRef<HTMLInputElement>(null);
  const b = useRef<HTMLInputElement>(null);
  useEffect(() => {
    for (const [el, v] of [[a.current, from], [b.current, to]] as const) if (el && el !== document.activeElement) el.value = v;
  }, [from, to]);
  return (
    <>
      <label className={`text-xs font-semibold text-muted ${className}`}>From<input ref={a} type="date" name="from" defaultValue={from} max={to || undefined} className="input mt-1" /></label>
      <label className={`text-xs font-semibold text-muted ${className}`}>To<input ref={b} type="date" name="to" defaultValue={to} min={from || undefined} className="input mt-1" /></label>
    </>
  );
}
