/**
 * One-off upgrade for databases created before printable forms (Nov 2026).
 * - Switches the Expense, Reimbursement and Income workflows to the new routes
 *   (requests already in progress keep the route they started with)
 * - Sets the form letterhead if empty
 * - Issues form numbers for expenses that were already approved
 * Run: npx tsx --conditions=react-server prisma/upgrade-forms.ts [--demo]
 */
import { db } from "../src/lib/db";
import { expenseSteps, incomeSteps } from "../src/lib/defaults";
import { actOnRequest, nextRefNo, recordView, rerouteToCurrentWorkflow, submitRequest } from "../src/lib/workflow";
import { DOC_INFO, type DocKind } from "../src/lib/documents";

async function main() {
  const org = await db.organization.findUniqueOrThrow({ where: { id: "org" } });
  if (!org.letterhead) {
    await db.organization.update({ where: { id: "org" }, data: { letterhead: [org.name.toUpperCase()].join("\n") } });
  }
  const t = { voucherLimit: org.voucherLimit, sdaThreshold: org.sdaThreshold };

  for (const [key, steps] of [["EXPENSE", expenseSteps(t.sdaThreshold)], ["REIMBURSE", expenseSteps(t.sdaThreshold)], ["INCOME", incomeSteps()]] as const) {
    const type = await db.requestType.findUnique({ where: { key }, include: { steps: true } });
    if (!type) continue;
    // Already on the forms-era route (or customised since): leave the admin's setup alone
    if (type.steps.some((st) => st.capturesSettlement)) continue;
    await db.$transaction([
      db.workflowStep.deleteMany({ where: { requestTypeId: type.id } }),
      db.workflowStep.createMany({
        data: steps.map((s, i) => ({ ...s, requestTypeId: type.id, order: i + 1, actionLabel: s.actionLabel ?? "Approve" })),
      }),
      db.requestType.update({
        where: { id: type.id },
        data: key === "INCOME"
          ? { notifyElderOnComplete: true, description: "Record money your department has collected. The treasurer confirms it on receipt." }
          : {},
      }),
    ]);
    console.log(`Workflow updated: ${type.name}`);
  }
  // signature lines for the other types' elder / pastor steps
  await db.workflowStep.updateMany({ where: { signsAs: null, name: { contains: "Elder in Charge" } }, data: { signsAs: "ELDER" } });
  await db.workflowStep.updateMany({ where: { signsAs: null, name: { contains: "Pastor" } }, data: { signsAs: "PASTOR" } });

  // Approved expenses: issue form numbers, or convert numbers issued under the older single-form rule
  const approved = await db.request.findMany({ where: { status: "APPROVED", type: { category: "EXPENSE" } }, orderBy: { completedAt: "asc" } });
  for (const r of approved) {
    if (r.docKind?.includes(",")) continue; // already in the current format
    await db.$transaction(async (tx) => {
      // the rule in force when these were issued went by amount alone
      const kinds: DocKind[] = r.amount >= t.sdaThreshold ? ["REQ", "SDA"] : r.amount >= t.voucherLimit ? ["REQ", "HONOUR"] : ["VOUCHER", "HONOUR"];
      let docNo: string | null = null;
      let certNo: string | null = null;
      for (const k of kinds) {
        if (k === "REQ") continue;
        // reuse a number that was already printed under the older rule; never leave gaps
        const existing = r.docKind === k ? r.docNo : null;
        const no = existing ?? (await nextRefNo(tx, DOC_INFO[k].prefix));
        if (k === "HONOUR") certNo = no;
        else docNo = no;
      }
      await tx.request.update({ where: { id: r.id }, data: { docKind: kinds.join(","), docNo, certNo } });
      console.log(`${r.refNo}: ${kinds.join(" + ")} · voucher ${docNo ?? "-"} · cert ${certNo ?? "-"}`);
    }, { maxWait: 10_000, timeout: 20_000 });
  }

  // Requests in progress move to the current routes (earlier approvals carry over)
  const pending = await db.request.findMany({ where: { status: "PENDING" }, select: { id: true, refNo: true } });
  for (const p of pending) if (await rerouteToCurrentWorkflow(p.id, null)) console.log(`${p.refNo}: moved to the current route`);

  // Steps that never applied to a request's amount are no longer listed
  const removed = await db.requestApproval.deleteMany({ where: { status: "SKIPPED", note: { startsWith: "Only required" } } });
  if (removed.count) console.log(`Removed ${removed.count} not-applicable ${removed.count === 1 ? "step" : "steps"}`);

  if (process.argv.includes("--demo")) {
    if (!(process.env.DATABASE_URL ?? "").startsWith("file:") && !process.argv.includes("--force")) {
      console.error("Skipping demo requests: not a local database (add --force for staging)");
    } else await demo();
  }
}

/** Adds demo requests for the new bands (skips any that already exist) */
async function demo() {
  if (!(await db.user.findUnique({ where: { email: "music@stewardflow.test" } }))) {
    console.log("Demo people not in this database – skipping demo requests");
    return;
  }
  const u = async (email: string) => (await db.user.findUniqueOrThrow({ where: { email } })).id;
  const d = async (code: string) => (await db.department.findUniqueOrThrow({ where: { code } })).id;
  const make = async (typeKey: string, email: string, dept: string, title: string, description: string, payee: string, items: [string, number, number][]) => {
    if (await db.request.findFirst({ where: { title } })) return null;
    const type = await db.requestType.findUniqueOrThrow({ where: { key: typeKey } });
    const requesterId = await u(email);
    const r = await db.$transaction(async (tx) =>
      tx.request.create({
        data: {
          refNo: await nextRefNo(tx, type.prefix), typeId: type.id, requesterId, departmentId: await d(dept), title, description, payee,
          expenseNature: type.category === "EXPENSE" ? "OFFICIAL" : null,
          amount: items.reduce((s, [, q, p]) => s + q * p, 0),
          lineItems: { create: items.map(([description, quantity, unitPrice], i) => ({ description, quantity, unitPrice, sortOrder: i })) },
          activities: { create: { userId: requesterId, action: "CREATED" } },
        },
      }),
    );
    await submitRequest(r.id, requesterId);
    return r.id;
  };
  const approve = async (id: string | null, email: string) => {
    if (!id) return;
    const uid = await u(email);
    await recordView(id, uid);
    await actOnRequest(id, uid, "APPROVE", null);
  };

  const big = await make("EXPENSE", "music@stewardflow.test", "MUS", "Sanctuary PA system upgrade",
    "Replace the mixer and two speakers ahead of the year-end crusade.", "Sound Systems Ghana Ltd",
    [["Digital mixer (16-channel)", 1, 7800], ["Powered speakers", 2, 2300]]);
  await approve(big, "elder.addo@stewardflow.test");
  await approve(big, "firstelder@stewardflow.test");

  const small = await make("EXPENSE", "children@stewardflow.test", "CHM", "Chalk and markers for Sabbath class",
    "Supplies for the children's division.", "Priscilla Ofori", [["Chalk (box)", 2, 15], ["Markers", 5, 10]]);
  await approve(small, "elder.agyeman@stewardflow.test");
  await approve(small, "pastor@stewardflow.test");

  await make("INCOME", "music@stewardflow.test", "MUS", "Choir concert ticket sales",
    "Tickets sold at the December choir concert.", "Concert attendees", [["Tickets", 120, 30]]);
  console.log("Demo requests added");
}

main()
  .then(() => setTimeout(() => process.exit(0), 1500))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
