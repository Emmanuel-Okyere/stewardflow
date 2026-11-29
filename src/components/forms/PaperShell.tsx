import Link from "next/link";
import { fileUrl } from "@/lib/storage";
import { PrintButton } from "../PrintButton";

/** A4 sheet with the church letterhead, used for plans and reports */
export function PaperShell({
  back, org, title, children,
}: {
  back: string;
  org: { name: string; letterhead: string | null; logoKey: string | null };
  title: string;
  children: React.ReactNode;
}) {
  const lines = (org.letterhead || org.name).split(/\r?\n/).filter(Boolean);
  return (
    <div className="min-h-dvh bg-canvas py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4; margin: 14mm; } @media print { .paper-sheet { padding: 0 !important; } }`}</style>
      <div className="no-print mx-auto mb-5 flex max-w-[210mm] items-center justify-between px-4">
        <Link href={back} className="text-sm font-semibold text-brand-600">← Back</Link>
        <PrintButton />
      </div>
      <article className="paper-sheet mx-auto w-full max-w-[210mm] bg-white px-[7%] py-[6%] text-[13px] leading-snug text-black shadow-xl print:max-w-none print:shadow-none" style={{ fontFamily: "Calibri, Carlito, 'Segoe UI', Arial, sans-serif" }}>
        <header className="mb-5 flex items-start justify-between gap-4 border-b-2 border-black pb-3">
          <div className="uppercase">
            {lines.map((l, i) => <p key={i} className={i === 0 ? "font-bold" : ""}>{l}</p>)}
            <p className="mt-2 text-[15px] font-bold tracking-wide">{title}</p>
          </div>
          {org.logoKey && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl(org.logoKey)!} alt="" className="h-14 max-w-[160px] object-contain" />
          )}
        </header>
        {children}
      </article>
    </div>
  );
}

export function SignOff({ people }: { people: { label: string; name: string | null; signatureKey: string | null; at: Date | null }[] }) {
  return (
    <div className="mt-10 grid grid-cols-2 gap-10">
      {people.map((p) => (
        <div key={p.label}>
          <div className="relative h-14 border-b border-dotted border-black/70">
            {p.signatureKey && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={fileUrl(p.signatureKey)!} alt="" className="absolute bottom-0 left-1 h-12 max-w-[85%] object-contain object-left-bottom" />
            )}
          </div>
          <p className="mt-1 font-semibold text-[#1b2a6b]">{p.name ?? ""}</p>
          <p className="text-xs">{p.label}{p.at ? ` · ${p.at.toLocaleDateString("en-GB")}` : ""}</p>
        </div>
      ))}
    </div>
  );
}
