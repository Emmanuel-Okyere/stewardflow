"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Download, X } from "lucide-react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

// The browser offers installation once, early on, so it is caught here for whichever button needs it
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const set = (e: InstallEvent | null) => { offer = e; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Registers the offline page and waits for the browser's install offer (in the root layout) */
export function InstallSetup() {
  useEffect(() => {
    const onOffer = (e: Event) => { e.preventDefault(); set(e as InstallEvent); };
    const onInstalled = () => set(null);
    window.addEventListener("beforeinstallprompt", onOffer);
    window.addEventListener("appinstalled", onInstalled);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => {
      window.removeEventListener("beforeinstallprompt", onOffer);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}

/** What to press when the browser has no install window of its own */
function steps(): string[] {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return ["Tap the Share button", "Choose Add to Home Screen", "Tap Add"];
  if (/Android/.test(ua)) return ["Open the browser menu (⋮)", "Choose Install app or Add to Home screen"];
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)) return ["Open the File menu", "Choose Add to Dock"];
  if (/Firefox/.test(ua)) return ["Open StewardFlow in Chrome or Edge", "Click the install icon in the address bar"];
  return ["Open the browser menu", "Choose Install StewardFlow, or Install page as app"];
}

/** "Install app": hidden once StewardFlow is already running as an app */
export function InstallButton({ className }: { className: string }) {
  const ready = useSyncExternalStore(subscribe, () => offer, () => null);
  const [show, setShow] = useState(false);
  const [help, setHelp] = useState<string[] | null>(null);
  useEffect(() => {
    const mode = window.matchMedia("(display-mode: standalone)");
    const update = () => setShow(!mode.matches && !(navigator as { standalone?: boolean }).standalone);
    update();
    mode.addEventListener("change", update);
    return () => mode.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!help) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setHelp(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [help]);
  if (!show) return null;

  async function install() {
    if (!ready) return setHelp(steps());
    try {
      await ready.prompt();
      await ready.userChoice;
    } catch {
      setHelp(steps()); // the browser wouldn't show its own window
    }
    set(null); // an offer can only be used once
  }

  return (
    <>
      <button type="button" onClick={() => void install()} className={className}><Download size={17} /> Install app</button>
      {help && createPortal(
        <div className="fixed inset-0 z-[60] grid place-items-center bg-ink/50 p-4" onClick={() => setHelp(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="install-title" className="w-full max-w-sm rounded-2xl bg-white p-5 text-ink shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="" className="h-11 w-11" />
              <p id="install-title" className="flex-1 text-lg font-extrabold">Install StewardFlow</p>
              <button type="button" autoFocus onClick={() => setHelp(null)} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-canvas"><X size={18} /></button>
            </div>
            <ol className="space-y-3">
              {help.map((s, i) => (
                <li key={s} className="flex items-center gap-3 text-sm font-semibold">
                  <span className="brand-gradient grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white">{i + 1}</span>{s}
                </li>
              ))}
            </ol>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
