import type { Pcts } from "@/lib/offering-math";

/** Colours for where money goes, used across the offerings screens */
export const SHARE_COLOR = { local: "#2a9d8f", conference: "#2f6db5", district: "#b08a3e" } as const;
export const SHARE_LABEL = { local: "Local", conference: "Conference", district: "District" } as const;

/** "50 · 40 · 10" as small coloured tags: Local / Conference / District */
export function SplitTag({ p, compact = false }: { p: Pcts; compact?: boolean }) {
  if (compact) {
    // one short line for tables: "All Conference" or "50 / 40 / 10" (Local / Conference / District)
    const one = ([["local", p.localPct], ["conference", p.conferencePct], ["district", p.districtPct]] as const).find(([, v]) => v === 100);
    return (
      <span className="block text-[10px] font-semibold text-muted" title={`Local ${p.localPct}% · Conference ${p.conferencePct}% · District ${p.districtPct}%`}>
        {one ? `All ${SHARE_LABEL[one[0]]}` : (["localPct", "conferencePct", "districtPct"] as const).map((k, i) => (
          <span key={k} style={{ color: Object.values(SHARE_COLOR)[i] }}>{i > 0 && <span className="text-muted/60"> / </span>}{p[k]}</span>
        ))}
      </span>
    );
  }
  const parts = ([["local", p.localPct], ["conference", p.conferencePct], ["district", p.districtPct]] as const).filter(([, v]) => v > 0);
  return (
    <span className="mt-0.5 flex flex-wrap gap-1">
      {parts.map(([k, v]) => (
        <span key={k} className="rounded px-1.5 py-px text-[10px] font-semibold" style={{ background: `${SHARE_COLOR[k]}1a`, color: SHARE_COLOR[k] === "#b08a3e" ? "#7a5c1f" : SHARE_COLOR[k] === "#2a9d8f" ? "#1f7a6f" : "#24558d" }}>
          {v === 100 ? `All ${SHARE_LABEL[k]}` : `${SHARE_LABEL[k]} ${v}%`}
        </span>
      ))}
    </span>
  );
}
