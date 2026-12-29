"use client";
import { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";

export type Setup = { secret: string; uri: string; qr: { size: number; path: string } };

const APPS = [
  ["Google Authenticator", "https://apps.apple.com/app/google-authenticator/id388497605", "https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2"],
  ["Microsoft Authenticator", "https://apps.apple.com/app/microsoft-authenticator/id983156458", "https://play.google.com/store/apps/details?id=com.azure.authenticator"],
] as const;

/** Steps 1 and 2: get the app, then add StewardFlow to it. On a phone the app opens directly; on a computer, scan. */
export function AuthenticatorSetup({ setup }: { setup: Setup }) {
  const [copied, setCopied] = useState(false);
  const QR = (
    <div className="mx-auto w-fit rounded-2xl border border-line bg-white p-3">
      <svg viewBox={`-2 -2 ${setup.qr.size + 4} ${setup.qr.size + 4}`} className="h-44 w-44" role="img" aria-label="QR code for your authenticator app" shapeRendering="crispEdges">
        <path d={setup.qr.path} fill="#0b1b2b" />
      </svg>
    </div>
  );
  return (
    <>
      <Step n={1} title="Get an authenticator app">
        <ul className="space-y-1 text-sm">
          {APPS.map(([name, ios, android]) => (
            <li key={name} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span>{name}</span>
              <span className="flex gap-3 text-xs font-semibold text-brand-700">
                <a href={ios} target="_blank" rel="noreferrer" className="hover:underline">iPhone</a>
                <a href={android} target="_blank" rel="noreferrer" className="hover:underline">Android</a>
              </span>
            </li>
          ))}
        </ul>
      </Step>
      <Step n={2} title="Add StewardFlow to it">
        <div className="hidden md:block">
          <p className="mb-3 text-sm text-muted">In the app, tap <b className="text-ink">+</b> and scan this.</p>
          {QR}
        </div>
        <div className="space-y-3 md:hidden">
          <a href={setup.uri} className="btn-secondary w-full"><ExternalLink size={16} /> Open in my authenticator</a>
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold text-muted">App on another phone? Scan this</summary>
            <div className="mt-3">{QR}</div>
          </details>
        </div>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-muted">Type a key instead</summary>
          <div className="mt-2 flex items-center gap-2 rounded-xl bg-canvas p-3">
            <code className="min-w-0 flex-1 break-all text-xs">{setup.secret.match(/.{1,4}/g)!.join(" ")}</code>
            <button
              type="button"
              className="btn-ghost shrink-0 !px-2 !py-1 text-xs"
              onClick={() => navigator.clipboard.writeText(setup.secret).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => {})}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </details>
      </Step>
    </>
  );
}

export function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="flex gap-3">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">{n}</span>
      <div className="min-w-0 flex-1">
        <h2 className="mb-2 mt-0.5 font-bold text-ink">{title}</h2>
        {children}
      </div>
    </section>
  );
}
