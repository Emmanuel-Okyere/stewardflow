import "server-only";
import { db } from "./db";

/** How long officers who have left can still finish the reports of their time */
export const FORMER_DAYS = 180;
export const formerCutoff = () => new Date(Date.now() - FORMER_DAYS * 86_400_000);

/**
 * Handing over between old and new officers.
 *
 * Officers appointed ahead of time wait as `incoming` until their start date, and those leaving keep an end date
 * while still in office. On the day, this switches everyone over. It runs from the daily job and, at most once
 * every few minutes, as people use the app, so it doesn't depend on the job being set up.
 */
export async function applyDueHandover(now = new Date()) {
  const [ending, starting, elders] = await Promise.all([
    db.membership.findMany({ where: { isActive: true, endDate: { lte: now } }, select: { id: true } }),
    db.membership.findMany({ where: { incoming: true, startDate: { lte: now } } }),
    db.department.findMany({ where: { nextElderFrom: { lte: now } } }),
  ]);
  if (!ending.length && !starting.length && !elders.length) return false;
  await db.$transaction(async (tx) => {
    await tx.membership.updateMany({ where: { id: { in: ending.map((m) => m.id) }, isActive: true }, data: { isActive: false } });
    for (const m of starting) {
      // someone still active in the same department simply changes office
      await tx.membership.updateMany({ where: { userId: m.userId, departmentId: m.departmentId, isActive: true, id: { not: m.id } }, data: { isActive: false, endDate: m.startDate } });
      await tx.membership.updateMany({ where: { id: m.id, incoming: true }, data: { incoming: false, isActive: true } });
    }
    for (const d of elders) {
      await tx.department.updateMany({
        where: { id: d.id, nextElderFrom: d.nextElderFrom },
        data: { elderInChargeId: d.nextElderId, formerElderId: d.elderInChargeId, formerElderUntil: d.nextElderFrom, nextElderId: null, nextElderFrom: null },
      });
    }
  }, { maxWait: 10_000, timeout: 30_000 });
  return true;
}

let lastCheck = 0;
export async function handoverTick() {
  if (Date.now() - lastCheck < 5 * 60_000) return;
  lastCheck = Date.now();
  await applyDueHandover().catch((e) => { lastCheck = 0; console.error("handover", e); });
}
