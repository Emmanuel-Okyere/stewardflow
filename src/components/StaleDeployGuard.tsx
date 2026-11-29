"use client";
import { useEffect } from "react";
import { isStaleDeployError, reloadOnce } from "@/lib/stale-deploy";

/**
 * Catches "old version" errors that happen outside React (a script file that no longer exists
 * after a deploy) and reloads the page once, before they can crash it.
 */
export function StaleDeployGuard() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => { if (isStaleDeployError(e.error ?? e.message)) reloadOnce(); };
    const onRejection = (e: PromiseRejectionEvent) => { if (isStaleDeployError(e.reason)) reloadOnce(); };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
