"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { canPreparePlan, canReview, committeeMemberIds, editableParts, lineApproved, officersFor, planTotals, withCommittee } from "@/lib/planning";
import { queueNotices, type Notice } from "@/lib/notify";
import { appUrl, button, esc } from "@/lib/mail";
import { money } from "@/lib/format";
import { requireOrg } from "@/lib/org";

type R = { error?: string; ok?: string } | null;
const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
/** "1,250.50" → 1250.5 */
const amountOf = (v: unknown) => Number(String(v ?? "").replace(/[,\s]/g, "")) || 0;
const done = () => revalidatePath("/", "layout");

async function loadPlan(id: string) {
  return db.deptPlan.findUniqueOrThrow({
    where: { id },
    include: { cycle: true, department: true, preparedBy: true, programmes: true, budgetLines: true },
  });
}

/** Everyone who should hear about a plan: whoever prepared it and the department's officers for that year */
async function planPeople(plan: { departmentId: string; preparedById: string; cycle: { kind: string; periodStart: Date; periodEnd: Date } }) {
  const officers = await officersFor(plan.cycle);
  return [...new Set([plan.preparedById, ...officers.filter((m) => m.departmentId === plan.departmentId).map((m) => m.userId)])];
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
  const cycle = await db.cycle.findUnique({ where: { id: cycleId } });
  if (!cycle || cycle.kind !== "PLAN" || cycle.status !== "OPEN" || !canPreparePlan(user, departmentId, cycle)) return;
  const existing = await db.deptPlan.findUnique({ where: { cycleId_departmentId: { cycleId, departmentId } } });
  const plan = existing ?? (await db.deptPlan.create({ data: { cycleId, departmentId, preparedById: user.id } }));
  if (!existing) await db.planNote.create({ data: { planId: plan.id, userId: user.id, action: "CREATED" } });
  redirect(`/plans/${plan.id}`);
}

type ProgIn = { key: string; title: string; objective?: string; plannedDate?: string; venue?: string; audience?: string };
type LineIn = { key?: string; programmeKey?: string; description: string; category?: string; requested: number | string };

export async function savePlan(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  const plan = await loadPlan(s(fd, "planId"));
  if (!canPreparePlan(user, plan.departmentId, plan.cycle)) return { error: "Only the department's officers for that year can edit this plan" };
  const parts = editableParts(plan);
  if (!parts.length) return { error: "This plan has been submitted and can no longer be edited" };

  let progs: ProgIn[] = [];
  let lines: LineIn[] = [];
  try {
    progs = (JSON.parse(s(fd, "programmes") || "[]") as ProgIn[]).filter((p) => p.title?.trim());
    lines = (JSON.parse(s(fd, "budget") || "[]") as LineIn[]).filter((l) => l.description?.trim() || amountOf(l.requested) > 0);
  } catch {
    return { error: "Couldn't read the plan. Please try again." };
  }
  const submit = s(fd, "intent") === "submit";
  if (submit) {
    if (!progs.length && !lines.length) return { error: "Add at least one programme or budget line" };
    const noDate = progs.find((p) => !p.plannedDate);
    if (noDate) return { error: `Add a date for "${noDate.title}"` };
    const bad = lines.find((l) => !l.description?.trim() || !(amountOf(l.requested) > 0));
    if (bad) return { error: "Each budget line needs a description and an amount" };
    if (!user.signatureKey) return { error: "Add your signature in My profile before submitting" };
  }

  // after a return, items the committee questioned must be changed, or answered in the reply
  const returned = plan.status === "RETURNED";
  const reply = s(fd, "reply");
  const oldProg = new Map(plan.programmes.map((p) => [p.id, p]));
  const oldLine = new Map(plan.budgetLines.map((l) => [l.id, l]));
  const dayOf = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");
  const cents = (v: number | string) => Math.round(amountOf(v) * 100) / 100;
  const progData = (p: ProgIn, i: number) => ({
    title: p.title.trim().slice(0, 200), objective: p.objective?.trim() || null, plannedDate: p.plannedDate ? new Date(p.plannedDate) : null,
    venue: p.venue?.trim() || null, audience: p.audience?.trim() || null, sortOrder: i,
  });
  const progChanged = (p: ProgIn) => {
    const o = oldProg.get(p.key), n = progData(p, 0);
    return !o || o.title !== n.title || o.objective !== n.objective || dayOf(o.plannedDate) !== dayOf(n.plannedDate) || o.venue !== n.venue || o.audience !== n.audience;
  };
  const lineChanged = (l: LineIn) => {
    const o = l.key ? oldLine.get(l.key) : undefined;
    return !o || o.description !== (l.description || "Budget item").trim().slice(0, 200) || o.requested !== cents(l.requested || 0) || o.category !== (l.category || "PROGRAMME");
  };
  const progParts = parts.includes("PROGRAMME"), lineParts = parts.includes("BUDGET");
  if (submit && returned && !reply) {
    const open = [
      ...(progParts ? progs.filter((p) => oldProg.get(p.key)?.decision === "QUERY" && !progChanged(p)).map((p) => p.title) : []),
      ...(lineParts ? lines.filter((l) => oldLine.get(l.key ?? "")?.decision === "QUERY" && !lineChanged(l)).map((l) => l.description) : []),
    ];
    if (open.length) return { error: `Change ${open.map((t) => `"${t}"`).join(", ")}, or reply to the committee` };
  }
  // what changed since it was returned, for the committee
  const changes: string[] = [];
  if (returned) {
    if (progParts) {
      for (const p of progs) { const o = oldProg.get(p.key); if (!o) changes.push(`added "${p.title}"`); else if (progChanged(p)) changes.push(`updated "${p.title}"`); }
      for (const o of plan.programmes) if (!progs.some((p) => p.key === o.id)) changes.push(`removed "${o.title}"`);
    }
    if (lineParts) {
      const cur = (await requireOrg()).currency;
      for (const l of lines) {
        const o = l.key ? oldLine.get(l.key) : undefined;
        if (!o) changes.push(`added "${l.description}" ${money(cents(l.requested), cur)}`);
        else if (o.requested !== cents(l.requested)) changes.push(`"${l.description}" ${money(o.requested, cur)} → ${money(cents(l.requested), cur)}`);
        else if (lineChanged(l)) changes.push(`updated "${l.description}"`);
      }
      for (const o of plan.budgetLines) if (!lines.some((l) => l.key === o.id)) changes.push(`removed "${o.description}" ${money(o.requested, cur)}`);
    }
  }
  const budgetDone = lineParts ? (lines.length ? null : new Date()) : plan.budgetReviewedAt;
  const progsDone = progParts ? (progs.length ? null : new Date()) : plan.programmesReviewedAt;
  const finished = submit && !!budgetDone && !!progsDone;
  const fresh = { decision: "PENDING", decisionNote: null, reviewedById: null, reviewedAt: null };

  try {
    await db.$transaction(async (tx) => {
      // claim it first, so a save can't cross with a committee's decision or another officer's submission
      const claim = await tx.deptPlan.updateMany({
        where: { id: plan.id, status: plan.status, returnedParts: plan.returnedParts },
        data: {
          objectives: s(fd, "objectives") || null,
          ...(submit
            ? {
                status: finished ? "FINALIZED" : "IN_REVIEW", ...(finished ? { finalizedAt: new Date() } : {}),
                submittedAt: plan.submittedAt ?? new Date(), preparedById: user.id, returnedParts: null,
                elderById: null, elderAt: null, elderComment: null, elderSignatureKey: null,
                // the other committee's finished review stands
                ...(lineParts ? { budgetReviewedAt: budgetDone, budgetReviewedById: null } : {}),
                ...(progParts ? { programmesReviewedAt: progsDone, programmesReviewedById: null } : {}),
              }
            : {}),
        },
      });
      if (!claim.count) throw new Error("This plan has just changed. Refresh the page and try again.");
      const idByKey = new Map<string, string>(plan.programmes.map((p) => [p.id, p.id]));
      if (progParts) {
        const keep = progs.map((p) => p.key).filter((k) => oldProg.has(k));
        await tx.planProgramme.deleteMany({ where: { planId: plan.id, id: { notIn: keep } } });
        for (const o of plan.programmes) if (!keep.includes(o.id)) idByKey.delete(o.id);
        for (const [i, p] of progs.entries()) {
          const o = oldProg.get(p.key);
          if (!o) idByKey.set(p.key, (await tx.planProgramme.create({ data: { planId: plan.id, ...progData(p, i) } })).id);
          else {
            // changed or answered: back to the committee, with its question still shown. Anything else keeps its decision
            const again = progChanged(p) || (submit && o.decision === "QUERY");
            await tx.planProgramme.update({ where: { id: o.id }, data: { ...progData(p, i), ...(again ? { ...fresh, suggestedDate: null, decisionNote: o.decision === "QUERY" || o.decision === "PENDING" ? o.decisionNote : null } : {}) } });
          }
        }
      }
      if (lineParts) {
        const keep = lines.map((l) => l.key ?? "").filter((k) => oldLine.has(k));
        await tx.planBudgetLine.deleteMany({ where: { planId: plan.id, id: { notIn: keep } } });
        for (const [i, l] of lines.entries()) {
          const o = l.key ? oldLine.get(l.key) : undefined;
          const data = {
            programmeId: l.programmeKey ? idByKey.get(l.programmeKey) ?? null : null,
            description: (l.description || "Budget item").trim().slice(0, 200),
            category: l.category || "PROGRAMME", requested: cents(l.requested || 0), sortOrder: i,
          };
          if (!o) await tx.planBudgetLine.create({ data: { planId: plan.id, ...data } });
          else {
            const again = lineChanged(l) || (submit && o.decision === "QUERY");
            await tx.planBudgetLine.update({ where: { id: o.id }, data: { ...data, ...(again ? { ...fresh, approvedAmount: null, decisionNote: o.decision === "QUERY" || o.decision === "PENDING" ? o.decisionNote : null } : {}) } });
          }
        }
      }
      await tx.planNote.create({
        data: {
          planId: plan.id, userId: user.id, action: submit ? (returned ? "RESUBMITTED" : "SUBMITTED") : "EDITED",
          note: [submit ? reply : "", changes.length ? `Changes: ${changes.join("; ")}` : ""].filter(Boolean).join("\n").slice(0, 2000) || null,
        },
      });
      if (finished) await tx.planNote.create({ data: { planId: plan.id, action: "FINALIZED" } });
    }, { maxWait: 10_000, timeout: 30_000 });
  } catch (e) {
    return { error: msg(e) };
  }

  if (submit) {
    const org = await requireOrg();
    const total = lines.reduce((a, l) => a + amountOf(l.requested), 0);
    const link = appUrl(`/plans/${plan.id}`);
    const [finance, programmes] = await Promise.all([
      lineParts && lines.length ? committeeMemberIds("BUDGET") : Promise.resolve([] as string[]),
      progParts && progs.length ? committeeMemberIds("PROGRAMME") : Promise.resolve([] as string[]),
    ]);
    const todo = new Map<string, string[]>();
    for (const id of finance) todo.set(id, [...(todo.get(id) ?? []), `the budget (${money(total, org.currency)})`]);
    for (const id of programmes) todo.set(id, [...(todo.get(id) ?? []), `${progs.length} programme${progs.length === 1 ? "" : "s"}`]);
    queueNotices([...todo].filter(([id]) => id !== user.id).map(([id, what]) =>
      notice(id, "plan_review", `For review: ${plan.department.name} ${plan.cycle.title}`,
        `<p><b>${esc(user.name)}</b> ${returned ? "updated and resubmitted" : "submitted"} the <b>${esc(plan.department.name)}</b> plan for <b>${esc(plan.cycle.title)}</b>.
         Please review ${esc(what.join(" and "))}.</p>`,
        `${plan.department.name} ${plan.cycle.title}: please review ${what.join(" and ")}.`, link)));
    done();
    redirect(`/plans/${plan.id}`);
  }
  done();
  return { ok: "Draft saved" };
}

/* ------------------------------ Return for changes ------------------------------ */

/**
 * A committee sends its part back with its queries (marked on the items, a comment, or both). The other
 * committee's part isn't touched: it can carry on, and what it has finished stands.
 */
export async function returnPlan(_: R, fd: FormData): Promise<R> {
  const kind = s(fd, "kind") === "PROGRAMME" ? "PROGRAMME" : "BUDGET";
  try {
    const { user, plan } = await assertReviewable(s(fd, "planId"), kind);
    const comment = s(fd, "comment");
    const queries = kind === "BUDGET"
      ? plan.budgetLines.filter((l) => l.decision === "QUERY").map((l) => `"${l.description}": ${l.decisionNote}`)
      : plan.programmes.filter((p) => p.decision === "QUERY").map((p) => `"${p.title}": ${p.decisionNote}`);
    if (!comment && !queries.length) return { error: "Say what needs to change" };
    const note = [comment, ...queries].filter(Boolean).join("\n").slice(0, 2000);
    const parts = [...(plan.status === "RETURNED" && plan.returnedParts ? plan.returnedParts.split(",") : []), kind];
    await db.$transaction(async (tx) => {
      const claim = await tx.deptPlan.updateMany({
        where: { id: plan.id, status: plan.status, returnedParts: plan.returnedParts },
        data: { status: "RETURNED", returnedParts: parts.join(","), elderById: user.id, elderAt: new Date(), elderComment: note, elderSignatureKey: null },
      });
      if (!claim.count) throw new Error("This plan has just changed. Refresh the page and try again.");
      await tx.planNote.create({ data: { planId: plan.id, userId: user.id, action: kind === "BUDGET" ? "RETURNED_BUDGET" : "RETURNED_PROGRAMME", note } });
    });
    const who = kind === "BUDGET" ? "Finance Committee" : "Programmes Committee";
    const what = kind === "BUDGET" ? "budget" : "programmes";
    queueNotices((await planPeople(plan)).filter((id) => id !== user.id).map((id) =>
      notice(id, "plan_returned", `Changes needed: ${plan.department.name} ${plan.cycle.title}`,
        `<p>The ${who} has questions about your ${what}:</p><blockquote>${esc(note).replace(/\n/g, "<br/>")}</blockquote><p>Update it and submit again.</p>`,
        `The ${who} has questions about the ${plan.department.name} ${what}. Update it and submit again.`, appUrl(`/plans/${plan.id}`))));
  } catch (e) {
    return { error: msg(e) };
  }
  done();
  return { ok: "Sent back to the department" };
}

/* ------------------------------ Committees ------------------------------ */

async function assertReviewable(planId: string, kind: "BUDGET" | "PROGRAMME") {
  const user = await requireUser();
  if (!(await canReview(user, kind))) throw new Error(kind === "BUDGET" ? "Only the Finance Committee can review budgets" : "Only the Programmes Committee can review programmes");
  const plan = await loadPlan(planId);
  if (!withCommittee(plan, kind)) throw new Error("This isn't with the committee");
  if (kind === "BUDGET" && plan.budgetReviewedAt) throw new Error("The budget review is already complete");
  if (kind === "PROGRAMME" && plan.programmesReviewedAt) throw new Error("The programme review is already complete");
  return { user, plan };
}

export async function reviewBudgetLine(_: R, fd: FormData): Promise<R> {
  try {
    const line = await db.planBudgetLine.findUniqueOrThrow({ where: { id: s(fd, "lineId") } });
    const { user } = await assertReviewable(line.planId, "BUDGET");
    const decision = s(fd, "decision");
    if (!["APPROVED", "REDUCED", "REJECTED", "QUERY", "PENDING"].includes(decision)) return { error: "Choose a decision" };
    if (decision === "QUERY" && !s(fd, "note")) return { error: "Write your question" };
    const amount = s(fd, "approvedAmount") ? Number(s(fd, "approvedAmount").replace(/[,\s]/g, "")) : NaN;
    if (decision === "REDUCED" && !(amount >= 0 && amount < line.requested)) return { error: "Enter an amount below what was requested" };
    await db.planBudgetLine.update({
      where: { id: line.id },
      data: {
        decision,
        approvedAmount: decision === "REDUCED" ? amount : decision === "APPROVED" ? line.requested : decision === "REJECTED" ? 0 : null,
        decisionNote: ["REDUCED", "QUERY"].includes(decision) ? s(fd, "note") || null : null,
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
    if (!["RECOMMENDED", "RESCHEDULED", "NOT_RECOMMENDED", "QUERY", "PENDING"].includes(decision)) return { error: "Choose a recommendation" };
    if (decision === "QUERY" && !s(fd, "note")) return { error: "Write your question" };
    const date = s(fd, "suggestedDate");
    if (decision === "RESCHEDULED" && !date) return { error: "Suggest a new date" };
    await db.planProgramme.update({
      where: { id: prog.id },
      data: {
        decision,
        suggestedDate: decision === "RESCHEDULED" ? new Date(date) : null,
        decisionNote: decision === "RECOMMENDED" ? null : s(fd, "note") || null,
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
    if (items.some((i) => i.decision === "QUERY")) return { error: "Send your queries to the department, or decide on those items" };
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
      queueNotices((await planPeople(plan)).map((id) =>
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

/* ------------------------------ Budget review during the year ------------------------------ */

/** The Finance Committee raises or lowers a final budget (e.g. mid-year). The original stays on record. */
export async function adjustBudget(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  if (!(await canReview(user, "BUDGET"))) return { error: "Only the Finance Committee can change a budget" };
  const plan = await loadPlan(s(fd, "planId"));
  if (plan.status !== "FINALIZED") return { error: "Only a final budget can be changed this way" };
  const reason = s(fd, "reason");
  if (!reason) return { error: "Give the reason for the change" };
  const read = (k: string) => { const v = s(fd, k).replace(/[,\s]/g, ""); return v === "" ? null : Math.round(Number(v) * 100) / 100; };
  const changes: { id: string; description: string; was: number; now: number }[] = [];
  for (const l of plan.budgetLines) {
    const now = read(`line_${l.id}`);
    if (now == null) continue;
    if (!(now >= 0)) return { error: `Enter a valid amount for "${l.description}"` };
    const was = lineApproved(l) ?? 0;
    if (now !== was) changes.push({ id: l.id, description: l.description, was, now });
  }
  const extra = s(fd, "newDescription").slice(0, 200), extraAmount = read("newAmount");
  if (extra || extraAmount) {
    if (!extra || !(extraAmount! > 0)) return { error: "The new line needs a description and an amount" };
  }
  if (!changes.length && !extra) return { error: "Nothing has changed" };
  const before = planTotals(plan.budgetLines).approved;
  const after = before + changes.reduce((a, c) => a + c.now - c.was, 0) + (extra ? extraAmount! : 0);
  const org = await requireOrg();
  const fmt = (n: number) => money(n, org.currency);
  const list = [...changes.map((c) => `"${c.description}" ${fmt(c.was)} → ${fmt(c.now)}`), ...(extra ? [`added "${extra}" ${fmt(extraAmount!)}`] : [])];
  try {
    await db.$transaction(async (tx) => {
      for (const c of changes) {
        const old = plan.budgetLines.find((l) => l.id === c.id)!;
        const hit = await tx.planBudgetLine.updateMany({ where: { id: c.id, adjustedAmount: old.adjustedAmount }, data: { adjustedAmount: c.now } });
        if (!hit.count) throw new Error("This budget has just been changed by someone else. Refresh the page and try again.");
        await tx.budgetAdjustment.create({ data: { planId: plan.id, lineId: c.id, description: c.description, was: c.was, now: c.now, reason, byId: user.id } });
      }
      if (extra) {
        const line = await tx.planBudgetLine.create({
          data: { planId: plan.id, description: extra, category: "OTHER", requested: 0, decision: "APPROVED", approvedAmount: 0, adjustedAmount: extraAmount, reviewedById: user.id, reviewedAt: new Date(), sortOrder: plan.budgetLines.length },
        });
        await tx.budgetAdjustment.create({ data: { planId: plan.id, lineId: line.id, description: extra, was: 0, now: extraAmount!, reason, byId: user.id } });
      }
      await tx.planNote.create({ data: { planId: plan.id, userId: user.id, action: "ADJUSTED", note: `${reason}\n${list.join("; ")}`.slice(0, 2000) } });
    }, { maxWait: 10_000, timeout: 20_000 });
  } catch (e) {
    return { error: msg(e) };
  }
  queueNotices((await planPeople(plan)).filter((id) => id !== user.id).map((id) =>
    notice(id, "budget_adjusted", `Budget changed: ${plan.department.name} ${plan.cycle.title}`,
      `<p>The Finance Committee changed the <b>${esc(plan.department.name)}</b> budget from <b>${esc(fmt(before))}</b> to <b>${esc(fmt(after))}</b>.</p><ul>${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul><p>Reason: ${esc(reason)}</p>`,
      `The ${plan.department.name} budget is now ${fmt(after)} (was ${fmt(before)}). Reason: ${reason}.`, appUrl(`/plans/${plan.id}`))));
  done();
  return { ok: `Budget is now ${fmt(after)}` };
}
