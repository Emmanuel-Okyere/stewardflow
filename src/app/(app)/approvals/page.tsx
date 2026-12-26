import Link from "next/link";
import { HandCoins, Inbox, CheckCheck, ArrowRight, ClipboardList } from "lucide-react";
import { planningQueue } from "@/lib/planning";
import { date } from "@/lib/format";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { myAckWhere, myQueueWhere, requestListInclude } from "@/lib/queries";
import { Empty, PageHeader } from "@/components/ui";
import { RequestList } from "@/components/RequestList";

export const metadata = { title: "My approvals" };

export default async function Approvals() {
  const user = await requireUser();
  const planning = await planningQueue(user);
  const [queue, done, toConfirm] = await Promise.all([
    db.request.findMany({
      where: { approvals: { some: myQueueWhere(user.id) } },
      include: requestListInclude,
      orderBy: { submittedAt: "asc" },
    }),
    db.request.findMany({
      where: { approvals: { some: { actedById: user.id } } },
      include: requestListInclude,
      orderBy: { updatedAt: "desc" },
      take: 10,
    }),
    db.request.findMany({ where: myAckWhere(user), include: requestListInclude, orderBy: { ackDueAt: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="My approvals" subtitle="Requests waiting for your review" />
      <div className="card mb-8 overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line px-5 py-4">
          <Inbox size={18} className="text-brand-600" />
          <h2 className="font-bold">Waiting for you</h2>
          <span className="brand-gradient ml-1 rounded-full px-2 py-0.5 text-xs font-bold text-white">{queue.length}</span>
        </div>
        {queue.length ? <RequestList rows={queue} /> : <Empty title="All caught up" icon={CheckCheck} />}
      </div>
      {toConfirm.length > 0 && (
        <div className="card mb-8 overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-5 py-4">
            <HandCoins size={18} className="text-emerald-700" />
            <h2 className="font-bold">Money to confirm</h2>
            <span className="ml-1 rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">{toConfirm.length}</span>
          </div>
          <RequestList rows={toConfirm} />
        </div>
      )}
      {planning.length > 0 && (
        <div className="card mb-8 overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-5 py-4">
            <ClipboardList size={18} className="text-brand-600" />
            <h2 className="font-bold">Plans and reports</h2>
            <span className="brand-gradient ml-1 rounded-full px-2 py-0.5 text-xs font-bold text-white">{planning.length}</span>
          </div>
          <ul className="divide-y divide-line">
            {planning.map((i) => (
              <li key={i.href + i.why}>
                <Link href={i.href} className="flex items-center gap-3 px-5 py-3.5 hover:bg-brand-50/40">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: i.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{i.title}</span>
                    <span className="block truncate text-xs text-muted">{i.subtitle}{i.at ? ` · ${date(i.at)}` : ""}</span>
                  </span>
                  <span className="chip bg-brand-50 text-brand-700">{i.why}</span>
                  <ArrowRight size={16} className="text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="card overflow-hidden">
        <div className="border-b border-line px-5 py-4"><h2 className="font-bold">Recently reviewed</h2></div>
        {done.length ? <RequestList rows={done} /> : <Empty title="Nothing reviewed yet" />}
      </div>
    </>
  );
}
