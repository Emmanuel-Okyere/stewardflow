"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/**
 * Makes a whole table row (or card) open a page: click anywhere, Enter/Space from the keyboard,
 * prefetch on hover so it opens instantly, and a dimmed state while the next page loads.
 */
export function RowLink({
  href, children, className = "", as = "tr",
}: { href: string; children: React.ReactNode; className?: string; as?: "tr" | "li" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const Tag = as;
  const go = (e: React.MouseEvent | React.KeyboardEvent) => {
    // let real links, buttons and text selection behave normally
    if ((e.target as HTMLElement).closest("a,button,input,select,textarea")) return;
    if (window.getSelection()?.toString()) return;
    if ("metaKey" in e && (e.metaKey || e.ctrlKey)) return void window.open(href, "_blank");
    start(() => router.push(href));
  };
  return (
    <Tag
      role="link"
      tabIndex={0}
      onClick={go}
      onKeyDown={(e: React.KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go(e))}
      onMouseEnter={() => router.prefetch(href)}
      onFocus={() => router.prefetch(href)}
      aria-busy={pending}
      className={`${className} cursor-pointer outline-none transition-opacity focus-visible:bg-brand-50 ${pending ? "opacity-60" : ""}`}
    >
      {children}
    </Tag>
  );
}
