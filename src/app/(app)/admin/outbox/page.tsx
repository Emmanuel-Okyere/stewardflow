import Link from "next/link";
import { Mail, MessageSquareText, RotateCcw, Send, CheckCircle2, CircleOff } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { date, plural } from "@/lib/format";
import { displayPhone } from "@/lib/phone";
import { hideReset, mailEnabled, smsEnabled } from "@/lib/notify";
import { Empty, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { retryMessages } from "../actions";

export const metadata = { title: "Message outbox" };

const STATUS: Record<string, string> = {
  SENT: "bg-emerald-50 text-emerald-700",
  FAILED: "bg-rose-50 text-rose-700",
  QUEUED: "bg-amber-50 text-amber-700",
  SENDING: "bg-sky-50 text-sky-700",
  LOGGED: "bg-slate-100 text-slate-600",
};

export default async function Outbox({ searchParams }: { searchParams: Promise<{ channel?: string; status?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const where = { ...(sp.channel ? { channel: sp.channel } : {}), ...(sp.status ? { status: sp.status } : {}) };
  const [rows, counts] = await Promise.all([
    db.emailLog.findMany({ where, orderBy: { createdAt: "desc" }, take: 100 }),
    db.emailLog.groupBy({ by: ["status"], _count: true }),
  ]);
  const msgs = rows.map((m) => (m.kind === "reset" ? { ...m, html: hideReset(m.html), body: hideReset(m.body) } : m));
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const channels = [
    { label: "Email (SMTP)", on: mailEnabled(), Icon: Mail },
    { label: "SMS (GIANT SMS)", on: smsEnabled(), Icon: MessageSquareText },
  ];
  const filters: [string, string][] = [["", "All"], ["email", "Email"], ["sms", "SMS"]];

  return (
    <>
      <PageHeader
        title="Message outbox"
        subtitle="Emails and SMS sent by StewardFlow"
        actions={
          <>
            {count("QUEUED") > 0 && (
              <form action={retryMessages}><SubmitButton className="btn-secondary" confirm="Send the queued messages now?"><Send size={16} /> Send {count("QUEUED")} queued</SubmitButton></form>
            )}
            {count("FAILED") > 0 && (
              <form action={retryMessages}><input type="hidden" name="failed" value="1" /><SubmitButton confirm="Try sending the failed messages again?"><RotateCcw size={16} /> Retry {count("FAILED")} failed</SubmitButton></form>
            )}
          </>
        }
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        {channels.map((c) => (
          <div key={c.label} className="card flex items-start gap-3 p-4">
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${c.on ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-500"}`}><c.Icon size={19} /></span>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 font-bold">
                {c.label}
                {c.on ? <CheckCircle2 size={15} className="text-emerald-600" /> : <CircleOff size={15} className="text-slate-400" />}
              </p>
              <p className="text-xs text-muted">{c.on ? "Connected" : "Not connected"}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="card overflow-hidden">
        <div className="flex gap-1 border-b border-line px-3 pt-3">
          {filters.map(([v, l]) => (
            <Link key={l} href={v ? `/admin/outbox?channel=${v}` : "/admin/outbox"} className={`border-b-2 px-3 pb-2.5 text-sm font-semibold ${(sp.channel ?? "") === v ? "border-brand-600 text-brand-700" : "border-transparent text-muted hover:text-ink"}`}>{l}</Link>
          ))}
        </div>
        {msgs.length === 0 ? <Empty title="No messages yet" icon={Mail} /> : (
          <ul className="divide-y divide-line">
            {msgs.map((m) => (
              <li key={m.id}>
                <details>
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3.5 hover:bg-brand-50/40">
                    {m.channel === "sms" ? <MessageSquareText size={16} className="text-accent" /> : <Mail size={16} className="text-brand-600" />}
                    <span className={`chip ${STATUS[m.status] ?? STATUS.LOGGED}`}>{m.status === "LOGGED" ? "Not sent (logged)" : m.status}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold">{m.channel === "sms" ? m.body : m.subject}</span>
                    <span className="text-xs text-muted">
                      {m.channel === "sms" ? displayPhone(m.to) : m.to} · {date(m.createdAt, true)}{m.attempts > 1 ? ` · ${m.attempts} attempts` : ""}
                    </span>
                  </summary>
                  {m.error && <p className="px-5 pb-2 text-sm text-rose-600">Error: {m.error}</p>}
                  {m.channel === "sms" ? (
                    <div className="border-t border-line bg-canvas p-5">
                      <div className="max-w-sm rounded-2xl rounded-bl-sm bg-white p-3 text-sm shadow-sm">{m.body}</div>
                      <p className="mt-2 text-xs text-muted">{m.body.length} characters · {m.body.length <= 160 ? "1 SMS" : plural(Math.ceil(m.body.length / 153), "SMS", "SMS")}</p>
                    </div>
                  ) : (
                    <iframe srcDoc={m.html} sandbox="" className="h-[460px] w-full border-t border-line bg-canvas" title={m.subject} />
                  )}
                </details>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
