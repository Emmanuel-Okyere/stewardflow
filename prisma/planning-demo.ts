/**
 * Demo data for Budget & Programmes, committees and departmental reports.
 * Used by the seed (fresh installs) and by upgrade-planning.ts (existing databases).
 * Skips anything that already exists, so it is safe to run twice.
 */
import { db } from "../src/lib/db";
import { DEFAULT_ROLES } from "../src/lib/defaults";
import { DEFAULT_REQUIRED } from "../src/lib/report-template";

const D = (s: string) => new Date(`${s}T12:00:00`);

export async function ensurePlanningSetup() {
  // Analytics access for the roles that should have it (existing databases kept the old flags)
  for (const r of DEFAULT_ROLES) {
    if ("reportsAccess" in r && r.reportsAccess) await db.role.updateMany({ where: { key: r.key }, data: { reportsAccess: true } });
  }
  for (const c of [
    { name: "Finance Committee", kind: "BUDGET", description: "Reviews each department's budget" },
    { name: "Programmes Committee", kind: "PROGRAMME", description: "Reviews and schedules departmental programmes" },
  ]) {
    if (!(await db.committee.findFirst({ where: { kind: c.kind } }))) await db.committee.create({ data: c });
  }
}

export async function seedPlanningDemo() {
  await ensurePlanningSetup();
  const user = async (email: string) => (await db.user.findUnique({ where: { email } }))?.id ?? null;
  const dept = async (code: string) => db.department.findUnique({ where: { code } });

  const [treasurer, first, clerk, pastor, elder1, elder2, youth, women, music, children] = await Promise.all(
    ["treasurer", "firstelder", "clerk", "pastor", "elder.addo", "elder.agyeman", "youth", "women", "music", "children"].map((e) => user(`${e}@stewardflow.test`)),
  );
  if (!treasurer || !first || !youth || !women || !music || !children || !elder1 || !elder2) {
    console.log("Demo users not found – skipping planning demo");
    return;
  }

  // Committee members
  const finance = await db.committee.findFirstOrThrow({ where: { kind: "BUDGET" } });
  const programmes = await db.committee.findFirstOrThrow({ where: { kind: "PROGRAMME" } });
  for (const [c, uid, chair] of [[finance, treasurer, true], [finance, first, false], [finance, clerk, false], [programmes, first, true], [programmes, pastor, false], [programmes, clerk, false]] as const) {
    if (!uid) continue;
    await db.committeeMember.upsert({ where: { committeeId_userId: { committeeId: c.id, userId: uid } }, create: { committeeId: c.id, userId: uid, isChair: chair }, update: {} });
  }

  if (await db.cycle.count()) {
    console.log("Planning cycles already exist – skipping demo plans and reports");
    return;
  }

  const cycle = (kind: string, title: string, year: number, start: string, end: string, due: string, status = "OPEN") =>
    db.cycle.create({
      data: { kind, title, year, periodStart: D(start), periodEnd: new Date(`${end}T23:59:59`), dueAt: new Date(`${due}T23:59:59`), status, requiredSections: kind === "REPORT" ? DEFAULT_REQUIRED.join(",") : null },
    });
  const plan2026 = await cycle("PLAN", "2026 Budget & Programmes", 2026, "2026-01-01", "2026-12-31", "2025-12-31", "CLOSED");
  const plan2027 = await cycle("PLAN", "2027 Budget & Programmes", 2027, "2027-01-01", "2027-12-31", "2026-12-31");
  const q3 = await cycle("REPORT", "Q3 2026 Report", 2026, "2026-07-01", "2026-09-30", "2026-10-14", "CLOSED");
  const q4 = await cycle("REPORT", "Q4 2026 Report", 2026, "2026-10-01", "2026-12-31", "2027-01-14");

  type P = { title: string; date: string; venue?: string; cost: [string, number, string?][]; decision?: string; suggested?: string; note?: string };
  async function makePlan(
    cycleId: string, code: string, preparer: string, elder: string | null, status: string, objectives: string, progs: P[],
    general: [string, number, string][], review?: { decide: boolean; reduce?: Record<string, number>; reject?: string[] },
  ) {
    const d = await dept(code);
    if (!d) return;
    const submitted = status !== "DRAFT";
    const p = await db.deptPlan.create({
      data: {
        cycleId, departmentId: d.id, preparedById: preparer, status, objectives,
        submittedAt: submitted ? D(cycleId === plan2026.id ? "2025-12-15" : "2026-11-20") : null,
        elderById: ["IN_REVIEW", "FINALIZED"].includes(status) ? elder : null,
        elderAt: ["IN_REVIEW", "FINALIZED"].includes(status) ? D(cycleId === plan2026.id ? "2025-12-20" : "2026-11-24") : null,
        elderSignatureKey: ["IN_REVIEW", "FINALIZED"].includes(status) && elder ? (await db.user.findUnique({ where: { id: elder } }))?.signatureKey : null,
        budgetReviewedAt: status === "FINALIZED" ? D("2026-01-10") : null,
        programmesReviewedAt: status === "FINALIZED" ? D("2026-01-12") : null,
        finalizedAt: status === "FINALIZED" ? D("2026-01-12") : null,
      },
    });
    let i = 0;
    for (const pr of progs) {
      const row = await db.planProgramme.create({
        data: {
          planId: p.id, title: pr.title, plannedDate: D(pr.date), venue: pr.venue ?? "Church auditorium", sortOrder: i++,
          decision: review?.decide ? pr.decision ?? "RECOMMENDED" : "PENDING",
          suggestedDate: review?.decide && pr.suggested ? D(pr.suggested) : null,
          decisionNote: review?.decide ? pr.note ?? null : null,
          reviewedById: review?.decide ? first : null,
        },
      });
      for (const [desc, amt, cat] of pr.cost) {
        const reduced = review?.reduce?.[desc];
        const rejected = review?.reject?.includes(desc);
        await db.planBudgetLine.create({
          data: {
            planId: p.id, programmeId: row.id, description: desc, requested: amt, category: cat ?? "PROGRAMME", sortOrder: i++,
            decision: review?.decide ? (rejected ? "REJECTED" : reduced != null ? "REDUCED" : "APPROVED") : "PENDING",
            approvedAmount: review?.decide ? (rejected ? 0 : reduced ?? amt) : null,
            decisionNote: reduced != null ? "Reduced in line with church priorities" : rejected ? "Not a priority this year" : null,
            reviewedById: review?.decide ? treasurer : null,
          },
        });
      }
    }
    for (const [desc, amt, cat] of general) {
      const reduced = review?.reduce?.[desc];
      await db.planBudgetLine.create({
        data: {
          planId: p.id, description: desc, requested: amt, category: cat, sortOrder: i++,
          decision: review?.decide ? (reduced != null ? "REDUCED" : "APPROVED") : "PENDING",
          approvedAmount: review?.decide ? reduced ?? amt : null, reviewedById: review?.decide ? treasurer : null,
        },
      });
    }
    await db.planNote.create({ data: { planId: p.id, userId: preparer, action: submitted ? "SUBMITTED" : "CREATED" } });
    if (["IN_REVIEW", "FINALIZED"].includes(status)) await db.planNote.create({ data: { planId: p.id, userId: elder, action: "APPROVED" } });
    if (status === "FINALIZED") await db.planNote.create({ data: { planId: p.id, action: "FINALIZED" } });
    return p;
  }

  // 2026 plans – final, so reports and analytics have budgets to compare against
  await makePlan(plan2026.id, "AYM", youth, elder1, "FINALIZED", "Grow youth participation in Sabbath programmes\nTrain 20 Pathfinder leaders",
    [
      { title: "Youth camp meeting", date: "2026-08-15", venue: "Greater Accra campground", cost: [["Transport", 3500], ["Feeding", 2500]] },
      { title: "Youth week of prayer", date: "2026-10-18", cost: [["Speaker honorarium", 1500], ["Publicity", 400]] },
      { title: "Pathfinder investiture", date: "2026-11-21", cost: [["Badges and scarves", 1800, "EQUIPMENT"]] },
      { title: "Youth Day", date: "2026-12-12", cost: [["Decoration and refreshments", 1200]] },
    ],
    [["Office stationery", 300, "ADMIN"]], { decide: true, reduce: { Feeding: 1800 } });
  await makePlan(plan2026.id, "WM", women, elder2, "FINALIZED", "Strengthen family ministry\nSupport widows in the church",
    [
      { title: "Women's Day", date: "2026-11-28", cost: [["Programme materials", 2200]] },
      { title: "Women's retreat", date: "2026-09-05", venue: "Aburi", cost: [["Venue and accommodation", 4500], ["Transport", 1500]] },
    ],
    [["Welfare support", 2000, "WELFARE"]], { decide: true, reduce: { "Venue and accommodation": 3500 } });
  await makePlan(plan2026.id, "MUS", music, elder1, "FINALIZED", "Improve worship sound",
    [{ title: "Choir cantata", date: "2026-12-19", cost: [["Robes", 3000, "EQUIPMENT"]] }],
    [["Microphones and cables", 1500, "EQUIPMENT"]], { decide: true });

  // 2027 plans – at different stages
  await makePlan(plan2027.id, "AYM", youth, elder1, "SUBMITTED", "Double Pathfinder membership\nRun two community outreaches",
    [
      { title: "Youth Week of Prayer", date: "2027-03-14", cost: [["Speaker honorarium", 1800], ["Publicity", 500]] },
      { title: "Pathfinder camporee", date: "2027-08-20", venue: "Kumasi", cost: [["Transport", 5200], ["Camping gear", 2400, "EQUIPMENT"]] },
      { title: "Community health walk", date: "2027-06-05", cost: [["T-shirts", 1500]] },
    ],
    [["Pathfinder uniforms subsidy", 2000, "EQUIPMENT"]]);
  const mus = await makePlan(plan2027.id, "MUS", music, elder1, "IN_REVIEW", "Train new choristers\nRecord a worship album",
    [
      { title: "Choir training weekend", date: "2027-02-20", cost: [["Trainer fee", 1200, "TRAINING"]] },
      { title: "Album recording", date: "2027-07-10", venue: "Studio", cost: [["Studio time", 8000]] },
      { title: "Christmas cantata", date: "2027-12-18", cost: [["Programme printing", 600]] },
    ],
    [["Keyboard repair", 900, "EQUIPMENT"]]);
  if (mus) {
    // Finance Committee has decided two lines so far
    const lines = await db.planBudgetLine.findMany({ where: { planId: mus.id }, orderBy: { sortOrder: "asc" } });
    await db.planBudgetLine.update({ where: { id: lines[0]!.id }, data: { decision: "APPROVED", approvedAmount: lines[0]!.requested, reviewedById: treasurer, reviewedAt: new Date() } });
    await db.planBudgetLine.update({ where: { id: lines[1]!.id }, data: { decision: "REDUCED", approvedAmount: 5000, decisionNote: "Let's record an EP first", reviewedById: treasurer, reviewedAt: new Date() } });
  }
  await makePlan(plan2027.id, "CHM", children, null, "DRAFT", "Children's Bible club every month",
    [{ title: "Vacation Bible School", date: "2027-08-02", cost: [["Craft materials", 900]] }], []);

  // Reports
  const aym = await dept("AYM");
  const wm = await dept("WM");
  const elderSig = async (id: string) => (await db.user.findUnique({ where: { id } }))?.signatureKey ?? null;
  if (aym) {
    const q3r = await db.deptReport.create({
      data: {
        cycleId: q3.id, departmentId: aym.id, preparedById: youth, status: "APPROVED",
        submittedAt: D("2026-10-10"), preparerSignatureKey: await elderSig(youth),
        elderById: elder1, elderAt: D("2026-10-12"), elderSignatureKey: await elderSig(elder1),
        answers: JSON.stringify({
          introduction: "A strong quarter, with the youth camp meeting as its highlight and growing Sabbath afternoon attendance.",
          participation: "Around 60 youth took part in programmes this quarter.",
          baptisms: "4",
          challenges: "Transport costs rose sharply before the camp meeting.",
          recommendations: "Book transport earlier and start a youth savings plan for camp.",
        }),
      },
    });
    const camp = await db.planProgramme.findFirst({ where: { title: "Youth camp meeting", plan: { departmentId: aym.id } } });
    if (camp) await db.reportProgrammeUpdate.create({ data: { reportId: q3r.id, programmeId: camp.id, status: "DONE", attendance: 45, actualCost: 4625, note: "45 youth attended" } });
    await db.planNote.createMany({ data: [{ reportId: q3r.id, userId: youth, action: "SUBMITTED" }, { reportId: q3r.id, userId: elder1, action: "APPROVED" }] });

    const q4r = await db.deptReport.create({
      data: { cycleId: q4.id, departmentId: aym.id, preparedById: youth, status: "DRAFT", answers: JSON.stringify({ introduction: "Week of prayer held in October." }) },
    });
    await db.planNote.create({ data: { reportId: q4r.id, userId: youth, action: "CREATED" } });
  }
  if (wm) {
    const r = await db.deptReport.create({
      data: {
        cycleId: q3.id, departmentId: wm.id, preparedById: women, status: "APPROVED",
        submittedAt: D("2026-10-20"), preparerSignatureKey: await elderSig(women),
        elderById: elder2, elderAt: D("2026-10-22"), elderSignatureKey: await elderSig(elder2),
        answers: JSON.stringify({
          introduction: "The women's retreat in Aburi was well attended and renewed fellowship.",
          challenges: "Fewer young women participating than hoped.",
          recommendations: "Pair younger women with mentors.",
        }),
      },
    });
    const retreat = await db.planProgramme.findFirst({ where: { title: "Women's retreat", plan: { departmentId: wm.id } } });
    if (retreat) await db.reportProgrammeUpdate.create({ data: { reportId: r.id, programmeId: retreat.id, status: "DONE", attendance: 38, actualCost: 4800 } });
    await db.planNote.createMany({ data: [{ reportId: r.id, userId: women, action: "SUBMITTED" }, { reportId: r.id, userId: elder2, action: "APPROVED" }] });

    const q4w = await db.deptReport.create({
      data: {
        cycleId: q4.id, departmentId: wm.id, preparedById: women, status: "SUBMITTED", submittedAt: new Date(), preparerSignatureKey: await elderSig(women),
        answers: JSON.stringify({
          introduction: "Women's Day preparations dominated the quarter.",
          challenges: "Late release of funds for Women's Day materials.",
          recommendations: "Submit requisitions at least four weeks ahead.",
        }),
      },
    });
    await db.planNote.create({ data: { reportId: q4w.id, userId: women, action: "SUBMITTED" } });
  }
  console.log("Planning demo added");
}
