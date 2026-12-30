import Link from "next/link";

/** "26–50 of 120" with First / Previous / Next / Last. `href` gives the address of a page. */
export function Pager({ page, size, total, noun, href }: { page: number; size: number; total: number; noun: string; href: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const count = total > size ? `${(page - 1) * size + 1}–${Math.min(page * size, total)} of ${total} ${noun}s` : `${total} ${noun}${total === 1 ? "" : "s"}`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-sm">
      <span className="text-muted">{count} · page {page} of {pages}</span>
      {pages > 1 && (
        <nav aria-label="Pages" className="flex gap-1">
          {([["First", 1], ["Previous", page - 1], ["Next", page + 1], ["Last", pages]] as const).map(([l, p]) =>
            p < 1 || p > pages || p === page ? (
              <span key={l} className="rounded-lg border border-line px-3 py-1.5 text-muted/50">{l}</span>
            ) : (
              <Link key={l} href={href(p)} className="rounded-lg border border-line px-3 py-1.5 font-semibold text-brand-600 hover:bg-brand-50">{l}</Link>
            ),
          )}
        </nav>
      )}
    </div>
  );
}
