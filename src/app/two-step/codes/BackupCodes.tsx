"use client";
import { useState } from "react";
import { Check, Copy, Download, KeyRound } from "lucide-react";
import { SubmitButton } from "@/components/SubmitButton";
import { codesSaved } from "../actions";

export function BackupCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const text = `StewardFlow backup codes\nEach one works once, if you don't have your phone.\n\n${codes.join("\n")}\n`;
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = "stewardflow-backup-codes.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div>
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><KeyRound size={24} /></span>
      <h1 className="mt-4 text-2xl font-extrabold text-ink">Save your backup codes</h1>
      <p className="mt-1 text-sm text-muted">If you lose your phone, each code signs you in once. They won&apos;t be shown again.</p>
      <ul className="mt-5 grid grid-cols-2 gap-2 rounded-2xl border border-line bg-white p-4 text-center font-mono font-bold">
        {codes.map((c) => <li key={c} className="rounded-lg bg-canvas py-2">{c}</li>)}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})} className="btn-secondary">{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy"}</button>
        <button type="button" onClick={download} className="btn-secondary"><Download size={16} /> Download</button>
      </div>
      <form action={codesSaved} className="mt-6 space-y-4">
        <label className="flex items-center gap-2.5 text-sm font-medium">
          <input type="checkbox" required checked={saved} onChange={(e) => setSaved(e.target.checked)} className="h-4 w-4 accent-brand-600" /> I&apos;ve saved these codes
        </label>
        <SubmitButton className="btn-primary w-full !py-3">Continue</SubmitButton>
      </form>
    </div>
  );
}
