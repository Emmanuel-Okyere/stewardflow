import { db } from "./db";

export const DEFAULT_ROLES = [
  { key: "ADMIN", name: "Administrator", description: "Manages members, departments, workflows and settings", oversight: true, isAdmin: true, system: true, reportsAccess: true },
  { key: "PASTOR", name: "Pastor", description: "District / resident pastor – full oversight", oversight: true , reportsAccess: true },
  { key: "FIRST_ELDER", name: "First Elder", description: "Head elder – full oversight", oversight: true , reportsAccess: true },
  { key: "TREASURER", name: "Treasurer", description: "Church treasurer – full oversight of finances", oversight: true , reportsAccess: true },
  { key: "ASST_TREASURER", name: "Assistant Treasurer", description: "Supports the treasurer", oversight: true , reportsAccess: true },
  { key: "CLERK", name: "Church Clerk", description: "Board secretary; keeps records and bookings" },
  { key: "ELDER", name: "Elder", description: "Elder who may oversee one or more departments" },
  { key: "AUDITOR", name: "Auditor", description: "Read-only oversight of every request", oversight: true , reportsAccess: true },
];

type StepDef = {
  name: string;
  approverKind: string;
  approverRoles?: string;
  actionLabel?: string;
  minAmount?: number;
  signsAs?: "ELDER" | "PASTOR" | "TREASURER";
  capturesSettlement?: boolean;
};

/** Expenses: Elder in Charge -> Pastor or First Elder -> (from the SDA threshold) Treasurer records payment */
export const expenseSteps = (sdaThreshold = 5000): StepDef[] => [
  { name: "Elder in Charge approval", approverKind: "LINE_MANAGER", signsAs: "ELDER" },
  { name: "Pastor / First Elder authorisation", approverKind: "ROLES", approverRoles: "PASTOR,FIRST_ELDER", actionLabel: "Authorise", signsAs: "PASTOR" },
  {
    name: "Treasurer payment", approverKind: "ROLES", approverRoles: "TREASURER,ASST_TREASURER", actionLabel: "Record payment",
    minAmount: sdaThreshold, signsAs: "TREASURER", capturesSettlement: true,
  },
];

/** Income: only the person who recorded it and the treasurer. The Elder in Charge is informed, not asked. */
export const incomeSteps = (): StepDef[] => [
  { name: "Treasurer confirms receipt", approverKind: "ROLES", approverRoles: "TREASURER,ASST_TREASURER", actionLabel: "Confirm receipt", signsAs: "TREASURER", capturesSettlement: true },
];

export const DEFAULT_TYPES: {
  key: string; name: string; prefix: string; description: string; category: string; icon: string; color: string;
  hasAmount: boolean; hasLineItems: boolean; requirePayee?: boolean; notifyElderOnComplete?: boolean; steps: StepDef[];
}[] = [
  {
    key: "EXPENSE", name: "Expense Requisition", prefix: "EXP", category: "EXPENSE", icon: "Receipt", color: "#1f4e8c",
    description: "Request church funds for a department activity or purchase.",
    hasAmount: true, hasLineItems: true, requirePayee: true,
    steps: expenseSteps(),
  },
  {
    key: "INCOME", name: "Income Record", prefix: "INC", category: "INCOME", icon: "HandCoins", color: "#2a9d8f",
    description: "Record money your department has collected. The treasurer confirms it on receipt.",
    hasAmount: true, hasLineItems: true, notifyElderOnComplete: true,
    steps: incomeSteps(),
  },
  {
    key: "PROGRAM", name: "Programme Proposal", prefix: "PRG", category: "GENERAL", icon: "CalendarDays", color: "#b5654a",
    description: "Propose an event or programme with its budget for board approval.",
    hasAmount: true, hasLineItems: true,
    steps: [
      { name: "Elder in Charge review", approverKind: "LINE_MANAGER", actionLabel: "Recommend", signsAs: "ELDER" },
      { name: "Church Clerk (board agenda)", approverKind: "ROLES", approverRoles: "CLERK", actionLabel: "Table for board" },
      { name: "Pastor's approval", approverKind: "ROLES", approverRoles: "PASTOR,FIRST_ELDER", signsAs: "PASTOR" },
    ],
  },
  {
    key: "FACILITY", name: "Facility Booking", prefix: "FAC", category: "GENERAL", icon: "Building2", color: "#2a7a9b",
    description: "Book the sanctuary, hall, vehicle or equipment for a programme.",
    hasAmount: false, hasLineItems: false,
    steps: [
      { name: "Elder in Charge review", approverKind: "LINE_MANAGER", signsAs: "ELDER" },
      { name: "Clerk confirmation", approverKind: "ROLES", approverRoles: "CLERK", actionLabel: "Confirm booking" },
    ],
  },
  {
    key: "REIMBURSE", name: "Reimbursement Claim", prefix: "RMB", category: "EXPENSE", icon: "Wallet", color: "#b08a3e",
    description: "Claim back money you spent on behalf of the church (attach receipts).",
    hasAmount: true, hasLineItems: true,
    steps: expenseSteps(),
  },
];

export const DEFAULT_COMMITTEES = [
  { name: "Finance Committee", kind: "BUDGET", description: "Reviews each department's budget" },
  { name: "Programmes Committee", kind: "PROGRAMME", description: "Reviews and schedules departmental programmes" },
];

/** Idempotently creates the default offices, committees and request types */
export async function ensureDefaults() {
  if ((await db.offeringItem.count()) === 0) {
    const { DEFAULT_OFFERING_ITEMS } = await import("./offerings");
    await db.offeringItem.createMany({ data: DEFAULT_OFFERING_ITEMS.map((x, sortOrder) => ({ ...x, sortOrder: x.kind === "REGULAR" ? sortOrder : 10 + sortOrder })) });
  }
  if ((await db.paymentAccount.count()) === 0) {
    await db.paymentAccount.createMany({
      data: ["Main account", "Auxiliary account", "Welfare account", "SSF account"].map((name, sortOrder) => ({ name, sortOrder })),
    });
  }
  for (const c of DEFAULT_COMMITTEES) {
    if (!(await db.committee.findFirst({ where: { kind: c.kind } }))) await db.committee.create({ data: c });
  }
  for (const r of DEFAULT_ROLES) {
    await db.role.upsert({ where: { key: r.key }, create: r, update: {} });
  }
  let i = 0;
  for (const t of DEFAULT_TYPES) {
    const { steps, ...rest } = t;
    const exists = await db.requestType.findUnique({ where: { key: t.key } });
    if (exists) continue;
    await db.requestType.create({
      data: {
        ...rest,
        sortOrder: i++,
        requireAttachment: t.key === "REIMBURSE",
        steps: { create: steps.map((s, idx) => ({ ...s, order: idx + 1, actionLabel: s.actionLabel ?? "Approve" })) },
      },
    });
  }
}
