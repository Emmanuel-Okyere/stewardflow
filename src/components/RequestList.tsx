import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { date, deptLabel, money } from "@/lib/format";
import { StatusBadge, TypeBadge } from "./ui";
import { RowLink } from "./RowLink";

export type RequestRow = {
  id: string;
  refNo: string;
  title: string;
  amount: number;
  currency: string;
  status: string;
  createdAt: Date;
  submittedAt: Date | null;
  completedAt?: Date | null;
  settleDate?: Date | null;
  type: { name: string; icon: string; color: string; hasAmount: boolean };
  department: { name: string };
  requester: { name: string };
  approvals: { name: string }[];
};

/** Table on desktop, stacked cards on mobile */
export function RequestList({ rows, basis = "submitted" }: { rows: RequestRow[]; basis?: "submitted" | "approved" | "paid" }) {
  // the date shown is the one the list is filtered by
  const day = (r: RequestRow) => date((basis === "approved" ? r.completedAt : basis === "paid" ? r.settleDate : r.submittedAt) ?? r.submittedAt ?? r.createdAt);
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full">
          <thead className="border-b border-line bg-brand-50/40">
            <tr>
              <th className="th">Request</th>
              <th className="th">Type</th>
              <th className="th hidden xl:table-cell">Raised by</th>
              <th className="th text-right">Amount</th>
              <th className="th">Status</th>
              <th className="th hidden xl:table-cell">Date</th>
              <th className="th hidden xl:table-cell" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <RowLink key={r.id} href={`/requests/${r.id}`} className="group hover:bg-brand-50/40">
                <td className="td">
                  <Link href={`/requests/${r.id}`} className="block min-w-0">
                    <span className="min-w-0">
                      <span className="block max-w-[190px] truncate font-semibold text-ink xl:max-w-[280px]">{r.title}</span>
                      <span className="block text-xs text-muted">
                        <span className="font-mono">{r.refNo}</span>
                        <span className="xl:hidden"> · {r.requester.name}</span>
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="td"><TypeBadge name={r.type.name} color={r.type.color} icon={r.type.icon} /></td>
                <td className="td hidden xl:table-cell">
                  <span className="block whitespace-nowrap text-ink">{r.requester.name}</span>
                  <span className="block whitespace-nowrap text-xs text-muted">{deptLabel(r)}</span>
                </td>
                <td className="td whitespace-nowrap text-right font-bold tabular-nums">{r.type.hasAmount ? money(r.amount, r.currency) : "—"}</td>
                <td className="td">
                  <StatusBadge status={r.status} />
                  {r.status === "PENDING" && r.approvals[0] && (
                    <span className="mt-1 block text-[11px] text-muted">{r.approvals[0].name}</span>
                  )}
                </td>
                <td className="td hidden whitespace-nowrap text-muted xl:table-cell">{day(r)}</td>
                <td className="td hidden xl:table-cell">
                  <Link href={`/requests/${r.id}`} className="text-muted group-hover:text-brand-600" aria-label="Open">
                    <ChevronRight size={18} />
                  </Link>
                </td>
              </RowLink>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line md:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/requests/${r.id}`} className="flex gap-3 p-4 active:bg-brand-50" prefetch>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate font-semibold">{r.title}</p>
                  {r.type.hasAmount && <p className="shrink-0 text-sm font-bold">{money(r.amount, r.currency)}</p>}
                </div>
                <p className="truncate text-xs text-muted">
                  {r.refNo} · {r.requester.name} · {deptLabel(r)}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <TypeBadge name={r.type.name} color={r.type.color} icon={r.type.icon} />
                  <StatusBadge status={r.status} />
                  <span className="ml-auto text-[11px] text-muted">{day(r)}</span>
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
