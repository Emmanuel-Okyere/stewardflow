"use client";
import { useCallback, useEffect, useState } from "react";
import { BellRing, Loader2, X } from "lucide-react";
import { removePushDevice, savePushDevice } from "@/app/(app)/push-actions";

type State = "loading" | "unsupported" | "install" | "blocked" | "off" | "on";
const LATER = "push-later";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const base64url = (b: ArrayBuffer | null) => btoa(String.fromCharCode(...new Uint8Array(b ?? new ArrayBuffer(0)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** This device's subscription, renewed if the app's key has changed */
async function subscription(publicKey: string, create: boolean) {
  const reg = await navigator.serviceWorker.register("/sw.js");
  let sub = await reg.pushManager.getSubscription();
  if (!sub && !create) return null;
  if (sub && base64url(sub.options.applicationServerKey) !== publicKey) {
    await sub.unsubscribe();
    sub = null;
  }
  if (!sub) {
    await navigator.serviceWorker.ready;
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  }
  return { endpoint: sub.endpoint, p256dh: base64url(sub.getKey("p256dh")), auth: base64url(sub.getKey("auth")) };
}

/** Keeps the device linked to whoever is signed in now (in the app layout) */
export function PushSync({ publicKey, sessionId }: { publicKey: string; sessionId: string }) {
  useEffect(() => {
    if (!supported() || Notification.permission !== "granted") return;
    void (async () => {
      const d = await subscription(publicKey, false);
      if (!d) return;
      const stamp = `${sessionId} ${d.endpoint}`;
      if (sessionStorage.getItem("push-saved") === stamp) return;
      const r = await savePushDevice(d, false);
      if ("ok" in r) sessionStorage.setItem("push-saved", stamp);
    })().catch(() => {});
  }, [publicKey, sessionId]);
  return null;
}

function usePush(publicKey: string) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      // iPhones only offer notifications inside the installed app
      if (!supported()) return setState(isApple() ? "install" : "unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      const sub = Notification.permission === "granted" ? await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null;
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  const turnOn = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const answer = await Notification.requestPermission(); // must come first: phones only allow it straight after a tap
      if (answer !== "granted") return setState(answer === "denied" ? "blocked" : "off");
      const d = await subscription(publicKey, true);
      const r = await savePushDevice(d!, true);
      if ("error" in r) return setError(r.error ?? null);
      setState("on");
    } catch {
      setError("This browser couldn't turn on notifications.");
    } finally {
      setBusy(false);
    }
  }, [publicKey]);

  const turnOff = useCallback(async () => {
    setBusy(true);
    try {
      const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (sub) {
        await removePushDevice(sub.endpoint);
        await sub.unsubscribe();
      }
      sessionStorage.removeItem("push-saved");
      setState("off");
    } catch {
      setError("Couldn't turn them off. Please try again.");
    } finally {
      setBusy(false);
    }
  }, []);

  return { state, busy, error, turnOn, turnOff };
}

/** My profile → Notifications */
export function PushRow({ publicKey }: { publicKey: string }) {
  const { state, busy, error, turnOn, turnOff } = usePush(publicKey);
  const note = { loading: "", unsupported: "Not available in this browser", install: "Install the app first", blocked: "Blocked in this browser's settings", off: "", on: "On" }[state];
  return (
    <div>
      <div className="flex min-h-8 items-center gap-2 text-sm">
        <BellRing size={16} className={state === "on" ? "text-emerald-600" : "text-muted"} />
        <span className="flex-1">On this device {note && <span className={`text-xs ${state === "on" ? "font-semibold text-emerald-700" : "text-muted"}`}>· {note}</span>}</span>
        {(state === "off" || state === "on") && (
          <button type="button" disabled={busy} onClick={() => void (state === "on" ? turnOff() : turnOn())} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold hover:bg-brand-50 disabled:opacity-50">
            {busy && <Loader2 size={13} className="animate-spin" />}{state === "on" ? "Turn off" : "Turn on"}
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-1 text-xs font-medium text-rose-600">{error}</p>}
    </div>
  );
}

/** Dashboard: offered once per device, until it's turned on or put off */
export function PushPrompt({ publicKey }: { publicKey: string }) {
  const { state, busy, error, turnOn } = usePush(publicKey);
  const [later, setLater] = useState(true);
  useEffect(() => setLater(!!localStorage.getItem(LATER)), []);
  if (later || state !== "off") return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-line">
      <BellRing size={20} className="shrink-0 text-brand-600" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-bold text-ink">Get notified on this device</p>
        {error && <p role="alert" className="text-rose-600">{error}</p>}
      </div>
      <button type="button" disabled={busy} onClick={() => void turnOn()} className="btn-primary !py-2">{busy && <Loader2 size={15} className="animate-spin" />} Turn on</button>
      <button type="button" aria-label="Not now" onClick={() => { localStorage.setItem(LATER, "1"); setLater(true); }} className="rounded-lg p-2 text-muted hover:bg-canvas"><X size={18} /></button>
    </div>
  );
}
