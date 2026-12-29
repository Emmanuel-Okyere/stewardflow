import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { notify } from "@/lib/notify";
import { money } from "@/lib/format";
import { getOrg } from "@/lib/org";
import { applyDueHandover } from "@/lib/handover";
import { districtStatus, DISTRICT_DUE_DAY } from "@/lib/accounts";

/**
 * Daily District reminder (Vercel cron, see vercel.json). Tells the Treasurer and Assistant Treasurer:
 *  - on the 1st: last month's District money is due this week
 *  - two days before the due day, if no requisition has been raised yet
 *  - every Monday while a month is overdue
 * Months that already have a requisition in approval only get the overdue reminder.
 */
export async function GET(req: Request) {
  // Vercel sends "Authorization: Bearer <CRON_SECRET>"; without the secret set, the reminder doesn't run
  const secret = process.env.CRON_SECRET;
  if (!secret) return new NextResponse("Set CRON_SECRET to turn on District reminders", { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Unauthorized", { status: 401 });

  const now = new Date();
  await applyDueHandover(now); // new officers whose day has come
  const day = now.getUTCDate();
  const status = await districtStatus(now);
  if (!status) return NextResponse.json({ sent: 0, reason: "no account" });
  const org = await getOrg();
  const cur = org?.currency ?? "GHS";

  const due = status.due.filter((m) => day === 1 || (day === DISTRICT_DUE_DAY - 2 && !m.raised.length));
  const overdue = now.getUTCDay() === 1 ? status.overdue : [];
  const months = [...overdue, ...due];
  if (!months.length) return NextResponse.json({ sent: 0 });

  const people = await db.user.findMany({
    where: { isActive: true, roles: { some: { role: { key: { in: ["TREASURER", "ASST_TREASURER"] } } } } },
    select: { id: true },
  });
  const total = money(months.reduce((a, m) => a + m.balance, 0), cur);
  const list = months.map((m) => `${m.label}: ${money(m.balance, cur)}${m.state === "OVERDUE" ? ` (overdue ${m.daysLate} days)` : ""}${m.raised.length ? ` · ${m.raised[0]!.refNo} in progress` : ""}`);
  const subject = overdue.length ? `District payment overdue: ${total}` : `District payment due this week: ${total}`;
  await notify(people.map((p) => ({
    userId: p.id,
    kind: "district_reminder",
    subject,
    html: `<p>${overdue.length ? "District funds are overdue." : `District funds are paid in the first week of the month (by the ${DISTRICT_DUE_DAY}th).`}</p>
<ul>${list.map((l) => `<li>${l}</li>`).join("")}</ul>
<p>Raise an Administration requisition marked as a District payment from the <b>Main account</b> page, so it can be approved and paid.</p>`,
    sms: `${subject}. ${list.join("; ")}. Raise the District requisition in StewardFlow.`,
  })));
  return NextResponse.json({ sent: people.length, months: months.map((m) => m.key) });
}
