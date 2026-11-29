/**
 * After a new deploy, a tab that was already open still points at the old version's script files and
 * server actions, which no longer exist. Those errors are fixed by simply reloading the page.
 */
const PATTERNS = [
  /ChunkLoadError/i,
  /Loading (CSS )?chunk [\w-]+ failed/i,
  /Failed to load chunk/i,
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /Server Action .* was not found/i,
  /Failed to find Server Action/i,
];

export function isStaleDeployError(error: unknown) {
  const e = error as { name?: string; message?: string } | null;
  const text = `${e?.name ?? ""} ${e?.message ?? String(error ?? "")}`;
  return PATTERNS.some((p) => p.test(text));
}

const KEY = "sf-reloaded-at";

/** Reload once; if we reloaded in the last 30 seconds, don't loop. Returns true when a reload started. */
export function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // storage blocked: still reload, the browser will stop a real loop
  }
  window.location.reload();
  return true;
}
