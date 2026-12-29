"use client";
import { useEffect, useRef, useState } from "react";
import { FileText, Loader2, ReceiptText, X } from "lucide-react";
import { shrinkImage } from "@/lib/shrink-image";

export type UploadLimits = { maxFileMb: number; maxTotalMb: number };
type Picked = { file: File; url: string | null };

/** Choose several receipts, a few at a time (e.g. one photo after another on a phone). Sent as "receipts". */
export function ReceiptPicker({ limits, label = "Add receipts", more = "Add another receipt", onCount }: { limits: UploadLimits; label?: string; more?: string; onCount?: (n: number) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const total = picked.reduce((n, p) => n + p.file.size, 0);
  const tooBig = picked.find((p) => p.file.size > limits.maxFileMb * 1024 * 1024);
  const problem = tooBig
    ? `${tooBig.file.name} is larger than ${limits.maxFileMb} MB`
    : total > limits.maxTotalMb * 1024 * 1024
      ? `Together these are over ${limits.maxTotalMb} MB. Send some now and the rest after.`
      : null;

  // the real file input always holds exactly what is listed, and blocks sending while something is wrong
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const dt = new DataTransfer();
    picked.forEach((p) => dt.items.add(p.file));
    el.files = dt.files;
    el.setCustomValidity(busy ? "Photos are still being prepared" : problem ?? "");
    onCount?.(picked.length);
  }, [picked, busy, problem, onCount]);

  async function add(list: FileList | null) {
    const files = [...(list ?? [])];
    if (!files.length) return;
    setBusy(true);
    const ready = await Promise.all(files.map((f) => shrinkImage(f)));
    setPicked((cur) => [
      ...cur,
      ...ready
        .filter((f) => !cur.some((c) => c.file.name === f.name && c.file.size === f.size))
        .map((file) => {
          const url = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
          if (url) urls.current.push(url);
          return { file, url };
        }),
    ]);
    setBusy(false);
  }

  return (
    <div>
      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line bg-white px-3 py-3 text-sm font-semibold text-brand-700 hover:bg-brand-50">
        {busy ? <Loader2 size={17} className="animate-spin" /> : <ReceiptText size={17} />}
        {busy ? "Preparing photos…" : picked.length ? more : label}
        <input ref={input} name="receipts" type="file" multiple accept="image/*,.pdf" className="sr-only" onChange={(e) => void add(e.currentTarget.files)} />
      </label>
      {picked.length > 0 && (
        <ul className="mt-2 grid grid-cols-3 gap-2">
          {picked.map((p, i) => (
            <li key={`${p.file.name}-${i}`} className="relative overflow-hidden rounded-xl border border-line bg-white">
              {p.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.url} alt="" className="h-20 w-full object-cover" />
              ) : (
                <span className="grid h-20 place-items-center text-brand-600"><FileText size={24} /></span>
              )}
              <span className="block truncate px-2 py-1 text-[11px] text-muted">{p.file.name}</span>
              <button type="button" onClick={() => setPicked((c) => c.filter((_, j) => j !== i))} aria-label={`Remove ${p.file.name}`} className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-ink/70 text-white hover:bg-rose-600">
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {problem && !busy && <p className="mt-2 text-sm font-medium text-rose-600">{problem}</p>}
    </div>
  );
}
