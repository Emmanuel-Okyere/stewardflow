import Link from "next/link";
import { ArrowRight, Inbox, FileClock, TrendingDown, TrendingUp, Sparkles, BellRing, HandCoins } from "lucide-react";
import { districtStatus } from "@/lib/accounts";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { creatableTypesWhere, visibleRequestsWhere } from "@/lib/access";
import { myAckWhere, myQueueWhere } from "@/lib/queries";
import { ago, money } from "@/lib/format";
import { Avatar, Empty, StatusBadge, TypeIcon } from "@/components/ui";
import { PushPrompt } from "@/components/PushNotifications";
import { pushPublicKey } from "@/lib/push";
import { MyDeptBalance } from "@/components/MyDeptBalance";

export const metadata = { title: "Dashboard" };

const ACTION_TEXT: Record<string, string> = {
  SUBMITTED: "submitted", APPROVED: "approved", REJECTED: "declined", RETURNED: "returned",
  VIEWED: "viewed", COMMENT: "commented on", COMPLETED: "completed", CANCELLED: "cancelled",
  PAYMENT_EDITED: "changed the payment details of", ACKNOWLEDGED: "confirmed receiving the money for", ACKNOWLEDGED_OUTSIDE: "had someone sign for the money for", RECEIPTS: "added receipts to", RECEIPT_REMOVED: "removed a receipt from",
};

export default async function Dashboard() {
  const user = await requireUser();
  const org = await requireOrg();
  const visible = visibleRequestsWhere(user);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  const [queue, queueCount, myOpen, spend, income, types, activity, byDept] = await Promise.all([
    db.requestApproval.findMany({
      where: myQueueWhere(user.id),
      include: { request: { include: { type: true, requester: true, department: true } } },
      orderBy: { activatedAt: "asc" },
      take: 5,
    }),
    db.requestApproval.count({ where: myQueueWhere(user.id) }),
    db.request.count({ where: { requesterId: user.id, status: { in: ["PENDING", "RETURNED", "DRAFT"] } } }),
    db.request.aggregate({
      _sum: { amount: true },
      where: { AND: [visible, { status: "APPROVED", completedAt: { gte: monthStart }, type: { category: "EXPENSE" } }] },
    }),
    db.request.aggregate({
      _sum: { amount: true },
      where: { AND: [visible, { status: "APPROVED", completedAt: { gte: monthStart }, type: { category: "INCOME" } }] },
    }),
    db.requestType.findMany({ where: creatableTypesWhere(user), orderBy: { sortOrder: "asc" } }),
    db.activity.findMany({
      where: { request: visible, action: { notIn: ["VIEWED", "ESCALATED"] } },
      include: { user: true, request: { select: { id: true, refNo: true, title: true } } },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    db.request.groupBy({
      by: ["departmentId"],
      _sum: { amount: true },
      where: { AND: [visible, { status: "APPROVED", type: { category: "EXPENSE" }, completedAt: { gte: new Date(new Date().getFullYear(), 0, 1) } }] },
    }),
  ]);
  const depts = await db.department.findMany({ where: { id: { in: byDept.map((d) => d.departmentId) } } });
  const deptBars = byDept
    .map((d) => ({ dept: depts.find((x) => x.id === d.departmentId)!, total: d._sum.amount ?? 0 }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);
  const maxBar = Math.max(1, ...deptBars.map((d) => d.total));

  // District reminder for the treasury: last month's District money is paid in the first week
  const district = user.canFinance ? await districtStatus().catch(() => null) : null;
  const districtOpen = district ? [...district.overdue, ...district.due] : [];
  const toConfirm = await db.request.findMany({ where: myAckWhere(user), orderBy: { ackDueAt: "asc" }, take: 3, select: { id: true, title: true, amount: true, settleAmount: true, currency: true } });
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const stats = [
    { label: "To review", value: String(queueCount), Icon: Inbox, href: "/approvals", tone: "from-[#1f4e8c] to-[#2a7a9b]" },
    { label: "Your open requests", value: String(myOpen), Icon: FileClock, href: "/requests?scope=mine", tone: "from-[#3d5a80] to-[#5c7c9e]" },
    { label: "Spent this month", value: money(spend._sum.amount ?? 0, org.currency), Icon: TrendingDown, href: "/requests?status=APPROVED", tone: "from-[#b5654a] to-[#d08c60]" },
    { label: "Received this month", value: money(income._sum.amount ?? 0, org.currency), Icon: TrendingUp, href: "/requests?status=APPROVED", tone: "from-[#2a9d8f] to-[#57b894]" },
  ];

  return (
    <div className="space-y-8">
      <PushPrompt publicKey={pushPublicKey()} />
      {districtOpen.length > 0 && (
        <Link href="/accounts" className={`flex items-center gap-3 rounded-2xl p-4 ring-1 transition hover:shadow-md ${district!.overdue.length ? "bg-rose-50 ring-rose-200" : "bg-amber-50 ring-amber-200"}`}>
          <BellRing size={20} className={district!.overdue.length ? "text-rose-600" : "text-amber-600"} />
          <div className="flex-1 text-sm">
            <div className="font-bold text-ink">
              {district!.overdue.length ? "District payment overdue" : "District payment due this week"}: {money(districtOpen.reduce((a, m) => a + m.balance, 0), org.currency)}
            </div>
            <div className="text-muted">For {districtOpen.map((m) => m.label).join(", ")}. {districtOpen.some((m) => m.raised.length) ? "A requisition is in progress." : "Raise the Administration requisition."}</div>
          </div>
          <ArrowRight size={18} className="text-muted" />
        </Link>
      )}
      {toConfirm.map((r) => (
        <Link key={r.id} href={`/requests/${r.id}#receive`} className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200 transition hover:shadow-md">
          <HandCoins size={20} className="shrink-0 text-emerald-700" />
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-bold text-ink">Did you receive {money(r.settleAmount ?? r.amount, r.currency)}?</div>
            <div className="truncate text-muted">{r.title}</div>
          </div>
          <ArrowRight size={18} className="text-muted" />
        </Link>
      ))}
      <section className="hero-bg relative overflow-hidden rounded-3xl p-6 text-white sm:p-8">
        <div className="absolute -right-10 -top-10 h-48 w-48 rotate-12 rounded-[2.5rem] border border-white/15 bg-white/5" />
        <div className="absolute bottom-[-40px] right-32 h-32 w-32 rounded-full border-8 border-[#2a9d8f]/30" />
        <p className="relative text-sm font-semibold text-[#8fd8c0]">{greet},</p>
        <h1 className="relative mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">{user.name.split(" ")[0]}</h1>
        <p className="relative mt-2 max-w-xl text-white/70">
          {queueCount
            ? `${queueCount} request${queueCount > 1 ? "s" : ""} waiting for your review.`
            : toConfirm.length ? "You have money to confirm." : "Nothing is waiting for you."}
        </p>
        <div className="relative mt-5 flex flex-wrap gap-2">
          <Link href="/requests/new" className="btn bg-white text-brand-700 hover:bg-brand-50">
            <Sparkles size={16} /> New request
          </Link>
          {queueCount > 0 && (
            <Link href="/approvals" className="btn border border-white/25 text-white hover:bg-white/10">
              Review now <ArrowRight size={16} />
            </Link>
          )}
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="card group p-4 transition hover:-translate-y-0.5 sm:p-5">
            <span className={`mb-3 grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br ${s.tone} text-white shadow-md`}>
              <s.Icon size={19} />
            </span>
            <p className="truncate text-lg font-extrabold text-ink sm:text-2xl">{s.value}</p>
            <p className="text-xs font-medium text-muted sm:text-sm">{s.label}</p>
          </Link>
        ))}
      </section>

      <MyDeptBalance departmentIds={[...new Set([...user.departmentIds, ...user.elderDepartmentIds])]} currency={org.currency} canOpen={user.canFinance || user.canAudit} />

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="font-bold">To review</h2>
            <Link href="/approvals" className="text-sm font-semibold text-brand-600 hover:underline">See all</Link>
          </div>
          {queue.length === 0 ? (
            <Empty title="Nothing to review" icon={Inbox} />
          ) : (
            <ul className="divide-y divide-line">
              {queue.map((a) => (
                <li key={a.id}>
                  <Link href={`/requests/${a.request.id}`} className="flex items-center gap-3 px-5 py-4 hover:bg-brand-50/50">
                    <TypeIcon name={a.request.type.icon} color={a.request.type.color} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{a.request.title}</p>
                      <p className="truncate text-xs text-muted">
                        {a.request.refNo} · {a.request.requester.name} · {a.request.department.name}
                      </p>
                    </div>
                    <div className="text-right">
                      {a.request.type.hasAmount && <p className="text-sm font-bold">{money(a.request.amount, a.request.currency)}</p>}
                      <p className="text-[11px] text-muted">{a.activatedAt ? ago(a.activatedAt) : ""}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-4 font-bold">New request</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {types.map((t) => (
              <Link key={t.id} href={`/requests/new?type=${t.key}`} className="flex items-center gap-3 rounded-xl border border-line p-3 transition hover:border-brand-200 hover:bg-brand-50/60">
                <TypeIcon name={t.icon} color={t.color} size="sm" />
                <span className="text-sm font-semibold">{t.name}</span>
              </Link>
            ))}
          </div>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-1 font-bold">Spending by department</h2>
          <p className="mb-5 text-xs text-muted">Approved this year</p>
          {deptBars.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">No approved spending yet.</p>
          ) : (
            <ul className="space-y-3.5">
              {deptBars.map((d) => (
                <li key={d.dept.id}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-semibold">{d.dept.name}</span>
                    <span className="font-bold tabular-nums">{money(d.total, org.currency)}</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-brand-50">
                    <div className="h-full rounded-full" style={{ width: `${(d.total / maxBar) * 100}%`, background: d.dept.color }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-4 font-bold">Recent activity</h2>
          {activity.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">Nothing yet.</p>
          ) : (
            <ul className="space-y-4">
              {activity.map((a) => (
                <li key={a.id} className="flex gap-3">
                  <Avatar name={a.user?.name ?? "System"} size={32} />
                  <div className="min-w-0 text-sm">
                    <p className="text-ink">
                      <b>{a.user?.name ?? "StewardFlow"}</b> {ACTION_TEXT[a.action] ?? a.action.toLowerCase()}{" "}
                      <Link href={`/requests/${a.request.id}`} className="font-semibold text-brand-600 hover:underline">{a.request.refNo}</Link>
                    </p>
                    <p className="truncate text-xs text-muted">{a.request.title} · {ago(a.createdAt)}</p>
                  </div>
                  {["APPROVED", "REJECTED", "RETURNED"].includes(a.action) && (
                    <span className="ml-auto"><StatusBadge status={a.action} /></span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
