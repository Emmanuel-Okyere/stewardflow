"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { approverIds, canReview, committeeMemberIds, isOfficerOf, planTotals } from "@/lib/planning";
import { queueNotices, type Notice } from "@/lib/notify";
import { appUrl, button, esc } from "@/lib/mail";
import { money } from "@/lib/format";
import { requireOrg } from "@/lib/org";

type R = { error?: string; ok?: string } | null;
const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
const done = () => revalidatePath("/", "layout");

async function loadPlan(id: string) {
  return db.deptPlan.findUniqueOrThrow({
    where: { id },
    include: { cycle: true, department: true, preparedBy: true, programmes: true, budgetLines: true },
  });
}

function notice(userId: string, kind: string, subject: string, body: string, sms: string, link: string): Notice {
  return {
    userId, kind, subject, sms: `${sms} ${link}`,
    html: `${body}<p style="margin-top:24px">${button(link, "Open")}</p>`,
  };
}

/* ------------------------------ Officers ------------------------------ */

export async function startPlan(fd: FormData) {
  const user = await requireUser();
  const cycleId = s(fd, "cycleId");
  const departmentId = s(fd, "departmentId");
  if (!isOfficerOf(user, departmentId)) return;
  const cycle = await db.cycle.findUnique({ where: { id: cycleId } });
  if (!cycle || cycle.kind !== "PLAN" || cycle.status !== "OPEN") return;
  const existing = await db.deptPlan.findUnique({ where: { cycleId_departmentId: { cycleId, departmentId } } });
  const plan = existing ?? (await db.deptPlan.create({ data: { cycleId, departmentId, preparedById: user.id } }));
  if (!existing) await db.planNote.create({ data: { planId: plan.id, userId: user.id, action: "CREATED" } });
  redirect(`/plans/${plan.id}`);
}

type ProgIn = { key: string; title: string; objective?: string; plannedDate?: string; venue?: string; audience?: string };
type LineIn = { programmeKey?: string; description: string; category?: string; requested: number | string };

export async function savePlan(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  const plan = await loadPlan(s(fd, "planId"));
  if (!isOfficerOf(user, plan.departmentId)) return { error: "Only the department's officers can edit this plan" };
  if (!["DRAFT", "RETURNED"].includes(plan.status)) return { error: "This plan has been submitted and can no longer be edited" };

  let progs: ProgIn[] = [];
  let lines: LineIn[] = [];
  try {
    progs = (JSON.parse(s(fd, "programmes") || "[]") as ProgIn[]).filter((p) => p.title?.trim());
    lines = (JSON.parse(s(fd, "budget") || "[]") as LineIn[]).filter((l) => l.description?.trim() || Number(l.requested) > 0);
  } catch {
    return { error: "Couldn't read the plan. Please try again." };
  }
  const submit = s(fd, "intent") === "submit";
  if (submit) {
    if (!progs.length && !lines.length) return { error: "Add at least one programme or budget line" };
    const noDate = progs.find((p) => !p.plannedDate);
    if (noDate) return { error: `Add a date for "${noDate.title}"` };
    const bad = lines.find((l) => !l.description?.trim() || !(Number(l.requested) > 0));
    if (bad) return { error: "Each budget line needs a description and an amount" };
    if (!user.signatureKey) return { error: "Add your signature in My profile before submitting" };
  }

  await db.$transaction(async (tx) => {
    await tx.planBudgetLine.deleteMany({ where: { planId: plan.id } });
    await tx.planProgramme.deleteMany({ where: { planId: plan.id } });
    const idByKey = new Map<string, string>();
    for (const [i, p] of progs.entries()) {
      const row = await tx.planProgramme.create({
        data: {
          planId: plan.id,
          title: p.title.trim().slice(0, 200),
          objective: p.objective?.trim() || null,
          plannedDate: p.plannedDate ? new Date(p.plannedDate) : null,
          venue: p.venue?.trim() || null,
          audience: p.audience?.trim() || null,
          sortOrder: i,
        },
      });
      idByKey.set(p.key, row.id);
    }
    for (const [i, l] of lines.entries()) {
      await tx.planBudgetLine.create({
        data: {
          planId: plan.id,
          programmeId: l.programmeKey ? idByKey.get(l.programmeKey) ?? null : null,
          description: (l.description || "Budget item").trim().slice(0, 200),
          category: l.category || "PROGRAMME",
          requested: Math.round(Number(l.requested || 0) * 100) / 100,
          sortOrder: i,
        },
      });
    }
    await tx.deptPlan.update({
      where: { id: plan.id },
      data: {
        objectives: s(fd, "objectives") || null,
        ...(submit ? { status: "SUBMITTED", submittedAt: new Date(), preparedById: user.id } : {}),
      },
    });
    await tx.planNote.create({ data: { planId: plan.id, userId: user.id, action: submit ? "SUBMITTED" : "EDITED" } });
  }, { maxWait: 10_000, timeout: 20_000 });

  if (submit) {
    const org = await requireOrg();
    const total = lines.reduce((a, l) => a + Number(l.requested || 0), 0);
    const link = appUrl(`/plans/${plan.id}`);
    queueNotices((await approverIds(plan.departmentId, user.id)).map((id) =>
      notice(id, "plan_submitted", `${plan.department.name}: ${plan.cycle.title} for your approval`,
        `<p><b>${esc(user.name)}</b> submitted the <b>${esc(plan.department.name)}</b> plan for <b>${esc(plan.cycle.title)}</b>:
         ${progs.length} programme${progs.length === 1 ? "" : "s"}, budget ${money(total, org.currency)}.</p>`,
        `${plan.department.name} submitted its ${plan.cycle.title} (${money(total, org.currency)}) for your approval.`, link)));
    done();
    redirect(`/plans/${plan.id}`);
  }
  done();
  return { ok: "Draft saved" };
}

/* ------------------------------ Elder in Charge ------------------------------ */

export async function elderDecidePlan(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  const plan = await loadPlan(s(fd, "planId"));
  if (plan.status !== "SUBMITTED") return { error: "This plan isn't waiting for approval" };
  const allowed = await approverIds(plan.departmentId, plan.preparedById);
  if (!allowed.includes(user.id)) return { error: "You're not the approver for this department" };
  const decision = s(fd, "decision");
  const comment = s(fd, "comment") || null;
  if (decision === "RETURN" && !comment) return { error: "Say what needs to change" };
  if (decision === "APPROVE" && !user.signatureKey) return { error: "Add your signature in My profile first" };

  const noBudget = plan.budgetLines.length === 0;
  const noProgs = plan.programmes.length === 0;
  const now = new Date();
  const status = decision === "RETURN" ? "RETURNED" : noBudget && noProgs ? "FINALIZED" : "IN_REVIEW";
  await db.$transaction([
    db.deptPlan.update({
      where: { id: plan.id },
      data: {
        status,
        elderById: user.id,
        elderAt: now,
        elderComment: comment,
        elderSignatureKey: decision === "APPROVE" ? user.signatureKey : null,
        ...(decision === "APPROVE" && noBudget ? { budgetReviewedAt: now } : {}),
        ...(decision === "APPROVE" && noProgs ? { programmesReviewedAt: now } : {}),
        ...(status === "FINALIZED" ? { finalizedAt: now } : {}),
      },
    }),
    db.planNote.create({ data: { planId: plan.id, userId: user.id, action: decision === "RETURN" ? "RETURNED" : "APPROVED", note: comment } }),
  ]);

  const link = appUrl(`/plans/${plan.id}`);
  const notices: Notice[] = [
    notice(plan.preparedById, "plan_elder",
      decision === "RETURN" ? `Returned: ${plan.department.name} ${plan.cycle.title}` : `Approved by ${user.name}: ${plan.department.name} ${plan.cycle.title}`,
      decision === "RETURN"
        ? `<p>${esc(user.name)} returned your plan for changes:</p><blockquote>${esc(comment ?? "")}</blockquote>`
        : `<p>${esc(user.name)} approved your plan. It now goes to the committees for review.</p>`,
      decision === "RETURN" ? `${user.name} returned your ${plan.cycle.title}: ${comment}` : `${user.name} approved your ${plan.cycle.title}; it's now with the committees.`,
      link),
  ];
  if (status === "IN_REVIEW") {
    const reviewers = new Set([...(noBudget ? [] : await committeeMemberIds("BUDGET")), ...(noProgs ? [] : await committeeMemberIds("PROGRAMME"))]);
    for (const id of reviewers) {
      notices.push(notice(id, "plan_review", `For committee review: ${plan.department.name} ${plan.cycle.title}`,
        `<p>The <b>${esc(plan.department.name)}</b> plan for <b>${esc(plan.cycle.title)}</b> is ready for committee review.</p>`,
        `${plan.department.name} ${plan.cycle.title} is ready for committee review.`, link));
    }
  }
  queueNotices(notices);
  done();
  return { ok: decision === "RETURN" ? "Returned to the department" : "Approved and sent to the committees" };
}

/* ------------------------------ Committees ------------------------------ */

async function assertReviewable(planId: string, kind: "BUDGET" | "PROGRAMME") {
  const user = await requireUser();
  if (!(await canReview(user, kind))) throw new Error(kind === "BUDGET" ? "Only the Finance Committee can review budgets" : "Only the Programmes Committee can review programmes");
  const plan = await loadPlan(planId);
  if (plan.status !== "IN_REVIEW") throw new Error("This plan isn't in committee review");
  if (kind === "BUDGET" && plan.budgetReviewedAt) throw new Error("The budget review is already complete");
  if (kind === "PROGRAMME" && plan.programmesReviewedAt) throw new Error("The programme review is already complete");
  return { user, plan };
}

export async function reviewBudgetLine(_: R, fd: FormData): Promise<R> {
  try {
    const line = await db.planBudgetLine.findUniqueOrThrow({ where: { id: s(fd, "lineId") } });
    const { user } = await assertReviewable(line.planId, "BUDGET");
    const decision = s(fd, "decision");
    if (!["APPROVED", "REDUCED", "REJECTED", "PENDING"].includes(decision)) return { error: "Choose a decision" };
    const amount = Number(s(fd, "approvedAmount"));
    if (decision === "REDUCED" && !(amount >= 0 && amount < line.requested)) return { error: "Enter an amount below what was requested" };
    await db.planBudgetLine.update({
      where: { id: line.id },
      data: {
        decision,
        approvedAmount: decision === "REDUCED" ? amount : decision === "APPROVED" ? line.requested : decision === "REJECTED" ? 0 : null,
        decisionNote: s(fd, "note") || null,
        reviewedById: decision === "PENDING" ? null : user.id,
        reviewedAt: decision === "PENDING" ? null : new Date(),
      },
    });
  } catch (e) {
    return { error: msg(e) };
  }
  done();
  return { ok: "Saved" };
}

export async function reviewProgramme(_: R, fd: FormData): Promise<R> {
  try {
    const prog = await db.planProgramme.findUniqueOrThrow({ where: { id: s(fd, "programmeId") } });
    const { user } = await assertReviewable(prog.planId, "PROGRAMME");
    const decision = s(fd, "decision");
    if (!["RECOMMENDED", "RESCHEDULED", "NOT_RECOMMENDED", "PENDING"].includes(decision)) return { error: "Choose a recommendation" };
    const date = s(fd, "suggestedDate");
    if (decision === "RESCHEDULED" && !date) return { error: "Suggest a new date" };
    await db.planProgramme.update({
      where: { id: prog.id },
      data: {
        decision,
        suggestedDate: decision === "RESCHEDULED" ? new Date(date) : null,
        decisionNote: s(fd, "note") || null,
        reviewedById: decision === "PENDING" ? null : user.id,
        reviewedAt: decision === "PENDING" ? null : new Date(),
      },
    });
  } catch (e) {
    return { error: msg(e) };
  }
  done();
  return { ok: "Saved" };
}

/** Finance Committee shortcut: approve every line still pending at the amount requested */
export async function approveRemainingLines(fd: FormData) {
  const { user, plan } = await assertReviewable(s(fd, "planId"), "BUDGET");
  const pending = plan.budgetLines.filter((l) => l.decision === "PENDING");
  await db.$transaction(pending.map((l) =>
    db.planBudgetLine.update({ where: { id: l.id }, data: { decision: "APPROVED", approvedAmount: l.requested, reviewedById: user.id, reviewedAt: new Date() } })));
  done();
}

export async function recommendRemainingProgrammes(fd: FormData) {
  const { user, plan } = await assertReviewable(s(fd, "planId"), "PROGRAMME");
  const pending = plan.programmes.filter((p) => p.decision === "PENDING");
  await db.$transaction(pending.map((p) =>
    db.planProgramme.update({ where: { id: p.id }, data: { decision: "RECOMMENDED", reviewedById: user.id, reviewedAt: new Date() } })));
  done();
}

export async function completeReview(_: R, fd: FormData): Promise<R> {
  const kind = s(fd, "kind") === "PROGRAMME" ? "PROGRAMME" : "BUDGET";
  try {
    const { user, plan } = await assertReviewable(s(fd, "planId"), kind);
    const items = kind === "BUDGET" ? plan.budgetLines : plan.programmes;
    if (items.some((i) => i.decision === "PENDING")) return { error: "Decide on every item first" };
    const now = new Date();
    const other = kind === "BUDGET" ? plan.programmesReviewedAt : plan.budgetReviewedAt;
    const finalize = !!other;
    await db.$transaction([
      db.deptPlan.update({
        where: { id: plan.id },
        data: {
          ...(kind === "BUDGET" ? { budgetReviewedAt: now, budgetReviewedById: user.id } : { programmesReviewedAt: now, programmesReviewedById: user.id }),
          ...(finalize ? { status: "FINALIZED", finalizedAt: now } : {}),
        },
      }),
      db.planNote.create({ data: { planId: plan.id, userId: user.id, action: kind === "BUDGET" ? "BUDGET_REVIEWED" : "PROGRAMMES_REVIEWED", note: s(fd, "note") || null } }),
      ...(finalize ? [db.planNote.create({ data: { planId: plan.id, action: "FINALIZED" } })] : []),
    ]);

    if (finalize) {
      const org = await requireOrg();
      const t = planTotals(plan.budgetLines);
      const lines = plan.budgetLines.length
        ? `Budget: requested ${money(t.requested, org.currency)}, approved ${money(t.approved, org.currency)}.`
        : "";
      const recs = plan.programmes.length
        ? `Programmes: ${plan.programmes.filter((p) => p.decision === "RECOMMENDED").length} recommended, ${plan.programmes.filter((p) => p.decision === "RESCHEDULED").length} moved, ${plan.programmes.filter((p) => p.decision === "NOT_RECOMMENDED").length} not recommended.`
        : "";
      const link = appUrl(`/plans/${plan.id}`);
      queueNotices([plan.preparedById, ...(plan.elderById ? [plan.elderById] : [])].map((id) =>
        notice(id, "plan_final", `Final: ${plan.department.name} ${plan.cycle.title}`,
          `<p>The committees have finished reviewing the <b>${esc(plan.department.name)}</b> plan.</p><p>${esc(lines)}<br/>${esc(recs)}</p>`,
          `${plan.department.name} ${plan.cycle.title} is final. ${lines}`, link)));
    }
  } catch (e) {
    return { error: msg(e) };
  }
  done();
  return { ok: "Review complete" };
}

export async function addPlanComment(fd: FormData) {
  const user = await requireUser();
  const note = s(fd, "note");
  const planId = s(fd, "planId") || null;
  const reportId = s(fd, "reportId") || null;
  if (!note || (!planId && !reportId)) return;
  await db.planNote.create({ data: { planId, reportId, userId: user.id, action: "COMMENT", note: note.slice(0, 2000) } });
  done();
}
