import "server-only";
import { db } from "./db";
import { formatTitle, titleKey } from "./titles";

export type TitleOption = { title: string; uses: number; deptIds: string[] };

/** Titles offered for a category, most used first, with the departments that have used each one */
export async function titleOptions(category: string): Promise<TitleOption[]> {
  const [titles, usage] = await Promise.all([
    db.requestTitle.findMany({ where: { category, isActive: true }, orderBy: [{ uses: "desc" }, { title: "asc" }], take: 500 }),
    db.request.groupBy({ by: ["title", "departmentId"], where: { type: { category } }, _count: { _all: true } }),
  ]);
  const depts = new Map<string, Set<string>>();
  for (const u of usage) {
    const k = titleKey(u.title);
    if (!depts.has(k)) depts.set(k, new Set());
    depts.get(k)!.add(u.departmentId);
  }
  return titles.map((t) => ({ title: t.title, uses: t.uses, deptIds: [...(depts.get(titleKey(t.title)) ?? [])] }));
}

/**
 * The title to save: an existing title (in its usual spelling) when it matches, otherwise the typed one tidied up.
 * `count` adds a use and remembers new titles.
 */
export async function settleTitle(category: string, typed: string, count: boolean): Promise<string> {
  const key = titleKey(typed);
  if (!key) return typed.trim();
  const found = await db.requestTitle.findUnique({ where: { category_key: { category, key } } });
  const title = found?.title ?? formatTitle(typed);
  if (count) {
    await db.requestTitle.upsert({
      where: { category_key: { category, key } },
      create: { category, key, title, uses: 1, lastUsedAt: new Date() },
      update: { uses: { increment: 1 }, lastUsedAt: new Date() },
    }).catch(() => null);
  }
  return title;
}
