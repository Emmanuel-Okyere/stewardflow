"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, RefreshCw, RotateCw, Home } from "lucide-react";
import { isStaleDeployError, reloadOnce } from "@/lib/stale-deploy";

/** Shown instead of Next.js's blank "Application error" screen */
export function ErrorView({ error, reset, home = "/dashboard" }: { error: Error & { digest?: string }; reset: () => void; home?: string }) {
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const stale = isStaleDeployError(error);
  const [reloading, setReloading] = useState(stale);

  useEffect(() => {
    console.error(error);
    // a newer version was deployed while this page was open: just load it
    if (stale && !reloadOnce()) setReloading(false);
  }, [error, stale]);

  if (reloading) {
    return (
      <div className="grid min-h-[50vh] place-items-center p-6 text-center text-sm text-muted">
        <p className="flex items-center gap-2"><RotateCw size={16} className="animate-spin" /> Loading the latest version…</p>
      </div>
    );
  }

  return (
    <div className="grid min-h-[60vh] place-items-center p-6">
      <div className="card w-full max-w-md p-6 text-center sm:p-8">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber-50 text-amber-600"><AlertTriangle size={22} /></span>
        <h1 className="mt-4 text-lg font-bold text-ink">Something went wrong</h1>
        <p className="mt-1.5 text-sm text-muted">
          {stale
            ? "StewardFlow was updated while this page was open. Reload to continue."
            : "This page couldn't finish loading. Your saved work is safe. Try again, and if it keeps happening, let your administrator know."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {!stale && (
            <button
              type="button"
              disabled={retrying}
              onClick={() => startRetry(() => { router.refresh(); reset(); })}
              className="btn-primary"
            >
              <RefreshCw size={16} className={retrying ? "animate-spin" : ""} /> Try again
            </button>
          )}
          <button type="button" onClick={() => window.location.reload()} className={stale ? "btn-primary" : "btn-secondary"}>
            <RotateCw size={16} /> Reload page
          </button>
          <a href={home} className="btn-secondary"><Home size={16} /> Home</a>
        </div>
        {error.digest && <p className="mt-5 font-mono text-[11px] text-muted/70">Reference: {error.digest}</p>}
      </div>
    </div>
  );
}
