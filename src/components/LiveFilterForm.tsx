"use client";
import { useEffect, useRef, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * A GET filter form that applies itself: typing updates the results after a short pause,
 * dropdowns apply as soon as they change. Enter still works.
 */
export function LiveFilterForm({ children, className = "", dim = true }: { children: ReactNode; className?: string; dim?: boolean }) {
  const form = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const apply = () => {
    if (!form.current) return;
    const params = new URLSearchParams();
    for (const [k, v] of new FormData(form.current)) if (typeof v === "string" && v.trim()) params.set(k, v.trim());
    const qs = params.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  const latest = useRef(apply);
  latest.current = apply;

  // set up once: a redraw (e.g. a window in the form closing) mustn't cancel a change that's about to apply
  useEffect(() => {
    const el = form.current;
    if (!el) return;
    const onInput = (e: Event) => {
      clearTimeout(timer.current);
      const t = e.target as HTMLInputElement;
      const typing = t.tagName === "INPUT" && t.type !== "hidden" && !t.hasAttribute("data-search-select");
      timer.current = setTimeout(() => latest.current(), typing ? 300 : 0);
    };
    el.addEventListener("input", onInput);
    el.addEventListener("change", onInput);
    return () => {
      el.removeEventListener("input", onInput);
      el.removeEventListener("change", onInput);
      clearTimeout(timer.current);
    };
  }, []);

  return (
    <form
      ref={form}
      onSubmit={(e) => { e.preventDefault(); clearTimeout(timer.current); apply(); }}
      className={dim ? `${className} transition-opacity ${pending ? "opacity-70" : ""}` : className}
      aria-busy={pending}
    >
      {children}
    </form>
  );
}
