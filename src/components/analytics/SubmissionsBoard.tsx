"use client";
import { useMemo, useState } from "react";
import { CheckCircle2, Clock, AlertTriangle, Minus, Search, ChevronLeft, ChevronRight, FileText, ClipboardList, PencilLine } from "lucide-react";

type Cycle = { id: string; title: string; kind: string; dueAt: string; cells: Record<string, string> };
type Dept = { id: string; name: string; color: string };

const STATE: Record<string, { label: string; group: Group; bg: string; fg: string; bar: string; Icon: typeof CheckCircle2 }> = {
  DONE:           { label: "Done",           group: "done",      bg: "#e7f6ef", fg: "#13734f", bar: "#2a9d8f", Icon: CheckCircle2 },
  DONE_LATE:      { label: "Done (late)",    group: "done",      bg: "#fdf3e1", fg: "#8a5a10", bar: "#7cc4a8", Icon: CheckCircle2 },
  SUBMITTED:      { label: "Submitted",      group: "submitted", bg: "#e6f0fb", fg: "#1f5a99", bar: "#2f6db5", Icon: Clock },
  SUBMITTED_LATE: { label: "Submitted late", group: "submitted", bg: "#fdf3e1", fg: "#8a5a10", bar: "#79a3d6", Icon: Clock },
  DRAFT:          { label: "Draft",          group: "notyet",    bg: "#f1f3f6", fg: "#55606e", bar: "#c9d0d9", Icon: PencilLine },
  MISSING:        { label: "Not started",    group: "notyet",    bg: "#f6f7f9", fg: "#7b8592", bar: "#e3e7ec", Icon: Minus },
  OVERDUE:        { label: "Overdue",        group: "overdue",   bg: "#fdecec", fg: "#b42318", bar: "#d64545", Icon: AlertTriangle },
};
type Group = "done" | "submitted" | "notyet" | "overdue";
const GROUPS: { key: Group | "all"; label: string; dot: string }[] = [
  { key: "all", label: "All", dot: "#94a3b8" },
  { key: "overdue", label: "Overdue", dot: "#d64545" },
  { key: "notyet", label: "Not in yet", dot: "#c9d0d9" },
  { key: "submitted", label: "Submitted", dot: "#2f6db5" },
  { key: "done", label: "Done", dot: "#2a9d8f" },
];
const ORDER = ["DONE", "DONE_LATE", "SUBMITTED", "SUBMITTED_LATE", "DRAFT", "MISSING", "OVERDUE"];
const PAGE_SIZES = [10, 20, 50];

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const short = (t: string) => t.replace(" Budget & Programmes", " Plan").replace("Departmental report", "Report");

export function SubmissionsBoard({ departments, cycles, year }: { departments: Dept[]; cycles: Cycle[]; year: number }) {
  const [cycleId, setCycleId] = useState<string>("all");
  const [group, setGroup] = useState<Group | "all">("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);

  const cols = cycleId === "all" ? cycles : cycles.filter((c) => c.id === cycleId);
  const stateOf = (c: Cycle, d: string) => c.cells[d] ?? "MISSING";

  const counts = useMemo(() => {
    // how many submissions (department × deadline) are in each state
    const k: Record<string, number> = { all: departments.length * cols.length, overdue: 0, notyet: 0, submitted: 0, done: 0 };
    for (const d of departments) for (const c of cols) k[STATE[stateOf(c, d.id)]!.group]!++;
    return k;
  }, [departments, cols]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return departments
      .filter((d) => !term || d.name.toLowerCase().includes(term))
      .filter((d) => group === "all" || cols.some((c) => STATE[stateOf(c, d.id)]!.group === group))
      .map((d) => ({ d, score: cols.filter((c) => STATE[stateOf(c, d.id)]!.group === "overdue").length }))
      .sort((a, b) => b.score - a.score || a.d.name.localeCompare(b.d.name))
      .map((x) => x.d);
  }, [departments, cols, q, group]);

  const pages = Math.max(1, Math.ceil(rows.length / size));
  const cur = Math.min(page, pages);
  const slice = rows.slice((cur - 1) * size, cur * size);
  const reset = () => setPage(1);

  if (cycles.length === 0) {
    return (
      <section className="card mb-6 px-5 py-12 text-center">
        <ClipboardList size={28} className="mx-auto mb-2 text-muted" />
        <h2 className="font-bold">Plan and report submissions</h2>
        <p className="mt-1 text-sm text-muted">No planning cycles for {year}. Create them in Admin → Planning cycles to track who has submitted.</p>
      </section>
    );
  }

  return (
    <section className="card mb-6 overflow-hidden">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-lg font-bold">Plan and report submissions</h2>
          <p className="text-xs text-muted">{departments.length} departments · {cycles.length} deadline{cycles.length === 1 ? "" : "s"} in {year}</p>
        </div>
      </header>

      {/* deadline cards */}
      <div className="flex gap-3 overflow-x-auto border-b border-line bg-canvas/40 px-5 py-4">
        <button type="button" onClick={() => { setCycleId("all"); reset(); }}
          className={`min-w-[150px] rounded-xl border px-4 py-3 text-left transition ${cycleId === "all" ? "border-brand-500 bg-white shadow-sm ring-2 ring-brand-500/20" : "border-line bg-white/70 hover:bg-white"}`}>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Every deadline</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{cycles.length}</p>
          <p className="text-xs text-muted">Show them all</p>
        </button>
        {cycles.map((c) => {
          const tally: Record<string, number> = {};
          for (const d of departments) { const st = stateOf(c, d.id); tally[st] = (tally[st] ?? 0) + 1; }
          const done = (tally.DONE ?? 0) + (tally.DONE_LATE ?? 0);
          const overdue = tally.OVERDUE ?? 0;
          const active = cycleId === c.id;
          return (
            <button key={c.id} type="button" onClick={() => { setCycleId(active ? "all" : c.id); reset(); }}
              className={`min-w-[210px] rounded-xl border px-4 py-3 text-left transition ${active ? "border-brand-500 bg-white shadow-sm ring-2 ring-brand-500/20" : "border-line bg-white/70 hover:bg-white"}`}>
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${c.kind === "PLAN" ? "bg-violet-50 text-violet-700" : "bg-sky-50 text-sky-700"}`}>
                  {c.kind === "PLAN" ? <ClipboardList size={11} /> : <FileText size={11} />} {c.kind === "PLAN" ? "Plan" : "Report"}
                </span>
                <span className="text-[11px] text-muted">Due {fmtDate(c.dueAt)}</span>
              </div>
              <p className="mt-1.5 truncate font-semibold" title={c.title}>{short(c.title)}</p>
              <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-canvas">
                {ORDER.map((st) => tally[st] ? <span key={st} style={{ width: `${(tally[st]! / departments.length) * 100}%`, background: STATE[st]!.bar }} title={`${STATE[st]!.label}: ${tally[st]}`} /> : null)}
              </div>
              <p className="mt-1.5 text-xs text-muted">
                <b className="text-ink">{done}</b> of {departments.length} done
                {overdue > 0 && <b className="ml-1.5" style={{ color: STATE.OVERDUE!.fg }}>· {overdue} overdue</b>}
              </p>
            </button>
          );
        })}
      </div>

      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 px-5 py-3">
        <label className="relative min-w-0 flex-1 basis-56">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => { setQ(e.target.value); reset(); }} placeholder="Find a department" className="input !py-2 !pl-9" />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {GROUPS.map((g) => (
            <button key={g.key} type="button" onClick={() => { setGroup(g.key); reset(); }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${group === g.key ? "border-ink bg-ink text-white" : "border-line bg-white text-muted hover:text-ink"}`}>
              <span className="h-2 w-2 rounded-full" style={{ background: g.dot }} /> {g.label}
              <span className={`tabular-nums ${group === g.key ? "text-white/70" : "text-muted/70"}`}>{counts[g.key]}</span>
            </button>
          ))}
        </div>
      </div>

      {/* matrix */}
      {slice.length === 0 ? (
        <p className="border-t border-line px-5 py-10 text-center text-sm text-muted">No departments match.</p>
      ) : (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full text-sm">
            <thead className="bg-canvas/70">
              <tr>
                <th className="th sticky left-0 z-10 bg-canvas">Department</th>
                {cols.map((c) => (
                  <th key={c.id} className="th whitespace-nowrap">
                    <span className="block">{short(c.title)}</span>
                    <span className="block text-[10px] font-medium normal-case tracking-normal text-muted">Due {fmtDate(c.dueAt)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {slice.map((d) => (
                <tr key={d.id} className="hover:bg-canvas/40">
                  <td className="td sticky left-0 z-10 whitespace-nowrap bg-white font-semibold">
                    <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: d.color }} />{d.name}
                  </td>
                  {cols.map((c) => {
                    const st = STATE[stateOf(c, d.id)]!;
                    const dim = group !== "all" && st.group !== group;
                    return (
                      <td key={c.id} className="td whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition ${dim ? "opacity-30" : ""}`} style={{ background: st.bg, color: st.fg }}>
                          <st.Icon size={13} /> {st.label}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* pagination */}
      <footer className="flex flex-wrap items-center gap-3 border-t border-line bg-canvas/40 px-5 py-3 text-sm">
        <span className="text-muted">
          {rows.length === 0 ? "0" : `${(cur - 1) * size + 1}–${Math.min(cur * size, rows.length)}`} of {rows.length} department{rows.length === 1 ? "" : "s"}
        </span>
        <label className="flex items-center gap-1.5 text-xs text-muted">
          Show
          <select value={size} onChange={(e) => { setSize(Number(e.target.value)); reset(); }} className="input !w-auto !py-1 !text-xs">
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <nav className="ml-auto flex items-center gap-1" aria-label="Pages">
          <button type="button" onClick={() => setPage(cur - 1)} disabled={cur === 1} className="btn-ghost !px-2 !py-1 disabled:opacity-30" aria-label="Previous page"><ChevronLeft size={16} /></button>
          {Array.from({ length: pages }, (_, i) => i + 1)
            .filter((n) => n === 1 || n === pages || Math.abs(n - cur) <= 1)
            .map((n, i, arr) => (
              <span key={n} className="flex items-center gap-1">
                {i > 0 && n - arr[i - 1]! > 1 && <span className="px-1 text-muted">…</span>}
                <button type="button" onClick={() => setPage(n)}
                  className={`h-8 min-w-8 rounded-lg px-2 text-sm font-semibold tabular-nums ${n === cur ? "bg-brand-600 text-white" : "text-muted hover:bg-white hover:text-ink"}`}>{n}</button>
              </span>
            ))}
          <button type="button" onClick={() => setPage(cur + 1)} disabled={cur === pages} className="btn-ghost !px-2 !py-1 disabled:opacity-30" aria-label="Next page"><ChevronRight size={16} /></button>
        </nav>
      </footer>
    </section>
  );
}
