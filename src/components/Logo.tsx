import { Check } from "lucide-react";

/** Gradient mark + wordmark. CSS gradients only (no SVG ids), so several logos can share a page. */
export function Logo({ light = false, small = false }: { light?: boolean; small?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        className={`brand-gradient grid place-items-center text-white shadow-md shadow-brand-600/30 ${small ? "h-8 w-8 rounded-[10px]" : "h-10 w-10 rounded-xl"}`}
        aria-hidden
      >
        <Check size={small ? 18 : 22} strokeWidth={3.5} />
      </span>
      <span className={`font-extrabold tracking-tight ${small ? "text-lg" : "text-xl"} ${light ? "text-white" : "text-ink"}`}>
        Steward
        <span
          className={`bg-clip-text text-transparent ${
            light ? "bg-gradient-to-r from-[#8ccfe0] to-[#8fd8c0]" : "bg-gradient-to-r from-[#1f6f8b] to-[#2a9d8f]"
          }`}
        >
          Flow
        </span>
      </span>
    </span>
  );
}
