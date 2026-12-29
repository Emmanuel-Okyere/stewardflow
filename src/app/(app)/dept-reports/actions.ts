"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { approverIds, canApproveReport, canPrepareReport, programmesInPeriod } from "@/lib/planning";
import { missingRequired, REPORT_SECTIONS, requiredList } from "@/lib/report-template";
import { queueNotices } from "@/lib/notify";
import { appUrl, button, esc } from "@/lib/mail";

type R = { error?: string; ok?: string } | null;
const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const done = () => revalidatePath("/", "layout");

export async function startReport(fd: FormData) {
  const user = await requireUser();
  const cycleId = s(fd, "cycleId");
  const departmentId = s(fd, "departmentId");
  const cycle = await db.cycle.findUnique({ where: { id: cycleId } });
  if (!cycle || cycle.kind !== "REPORT" || cycle.status !== "OPEN" || !(await canPrepareReport(user, departmentId, cycle))) return;
  const existing = await db.deptReport.findUnique({ where: { cycleId_departmentId: { cycleId, departmentId } } });
  const rep = existing ?? (await db.deptReport.create({ data: { cycleId, departmentId, preparedById: user.id } }));
  if (!existing) await db.planNote.create({ data: { reportId: rep.id, userId: user.id, action: "CREATED" } });
  redirect(`/dept-reports/${rep.id}`);
}

export async function saveReport(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  const rep = await db.deptReport.findUniqueOrThrow({ where: { id: s(fd, "reportId") }, include: { cycle: true, department: true } });
  if (!(await canPrepareReport(user, rep.departmentId, rep.cycle))) return { error: "Only the officers who served in that period can edit this report" };
  if (!["DRAFT", "RETURNED"].includes(rep.status)) return { error: "This report has been submitted" };

  const answers: Record<string, string> = {};
  for (const sec of REPORT_SECTIONS) for (const f of sec.fields) {
    const v = s(fd, `a_${f.key}`);
    if (v) answers[f.key] = f.type === "number" ? String(Math.max(0, Number(v) || 0)) : v.slice(0, 5000);
  }

  const progs = await programmesInPeriod(rep.departmentId, rep.cycle.periodStart, rep.cycle.periodEnd);
  const updates = progs.map((p) => ({
    programmeId: p.id,
    status: ["DONE", "POSTPONED", "CANCELLED", "UPCOMING"].includes(s(fd, `pu_status_${p.id}`)) ? s(fd, `pu_status_${p.id}`) : "UPCOMING",
    attendance: s(fd, `pu_att_${p.id}`) ? Math.max(0, Math.round(Number(s(fd, `pu_att_${p.id}`)) || 0)) : null,
    actualCost: s(fd, `pu_cost_${p.id}`) ? Math.max(0, Number(s(fd, `pu_cost_${p.id}`)) || 0) : null,
    note: s(fd, `pu_note_${p.id}`) || null,
  }));

  const submit = s(fd, "intent") === "submit";
  if (submit) {
    const missing = missingRequired(requiredList(rep.cycle), answers, updates.some((u) => u.status !== "UPCOMING"));
    if (missing.length) return { error: `Please fill in: ${missing.map((m) => m.title).join(", ")}` };
    if (!user.signatureKey) return { error: "Add your signature in My profile before submitting" };
  }

  await db.$transaction([
    db.reportProgrammeUpdate.deleteMany({ where: { reportId: rep.id } }),
    ...updates.map((u) => db.reportProgrammeUpdate.create({ data: { reportId: rep.id, ...u } })),
    db.deptReport.update({
      where: { id: rep.id },
      data: {
        answers: JSON.stringify(answers),
        ...(submit ? { status: "SUBMITTED", submittedAt: new Date(), preparedById: user.id, preparerSignatureKey: user.signatureKey } : {}),
      },
    }),
    db.planNote.create({ data: { reportId: rep.id, userId: user.id, action: submit ? "SUBMITTED" : "EDITED" } }),
  ]);

  if (submit) {
    const link = appUrl(`/dept-reports/${rep.id}`);
    queueNotices((await approverIds(rep.departmentId, user.id, rep.cycle)).map((id) => ({
      userId: id,
      kind: "report_submitted",
      subject: `${rep.department.name}: ${rep.cycle.title} for your approval`,
      sms: `${rep.department.name} submitted its ${rep.cycle.title} for your approval. ${link}`,
      html: `<p><b>${esc(user.name)}</b> submitted the <b>${esc(rep.department.name)}</b> ${esc(rep.cycle.title)}.</p><p style="margin-top:24px">${button(link, "Review report")}</p>`,
    })));
    done();
    redirect(`/dept-reports/${rep.id}`);
  }
  done();
  return { ok: "Draft saved" };
}

export async function elderDecideReport(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  const rep = await db.deptReport.findUniqueOrThrow({ where: { id: s(fd, "reportId") }, include: { cycle: true, department: true } });
  if (rep.status !== "SUBMITTED") return { error: "This report isn't waiting for approval" };
  if (!(await canApproveReport(user, rep))) return { error: "You're not the approver for this department" };
  const decision = s(fd, "decision");
  const comment = s(fd, "comment") || null;
  if (decision === "RETURN" && !comment) return { error: "Say what needs to change" };
  if (decision === "APPROVE" && !user.signatureKey) return { error: "Add your signature in My profile first" };
  await db.$transaction([
    db.deptReport.update({
      where: { id: rep.id },
      data: {
        status: decision === "RETURN" ? "RETURNED" : "APPROVED",
        elderById: user.id,
        elderAt: new Date(),
        elderComment: comment,
        elderSignatureKey: decision === "APPROVE" ? user.signatureKey : null,
      },
    }),
    db.planNote.create({ data: { reportId: rep.id, userId: user.id, action: decision === "RETURN" ? "RETURNED" : "APPROVED", note: comment } }),
  ]);
  const link = appUrl(`/dept-reports/${rep.id}`);
  queueNotices([{
    userId: rep.preparedById,
    kind: "report_decided",
    subject: `${decision === "RETURN" ? "Returned" : "Approved"}: ${rep.department.name} ${rep.cycle.title}`,
    sms: `${user.name} ${decision === "RETURN" ? `returned your ${rep.cycle.title}: ${comment}` : `approved your ${rep.cycle.title}.`} ${link}`,
    html: `<p>${esc(user.name)} ${decision === "RETURN" ? "returned your report for changes:" : "approved your report. It has been filed."}</p>${comment ? `<blockquote>${esc(comment)}</blockquote>` : ""}<p style="margin-top:24px">${button(link, "Open report")}</p>`,
  }]);
  done();
  return { ok: decision === "RETURN" ? "Returned to the department" : "Approved and filed" };
}
