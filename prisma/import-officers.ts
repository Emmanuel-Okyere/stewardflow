/**
 * Loads the 2026 officers: departments, people, positions, church offices and committees.
 * Safe to run more than once. People are matched by name first (so an admin created on the
 * Setup page isn't duplicated), then by placeholder email.
 *
 * Production (any database), after the Setup page:   npm run db:officers
 * People are created without passwords; send them invites from Members once their real emails are in.
 */
import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";
import { putFile } from "../src/lib/storage";
import { allNames, COMMITTEES_2026, DEPARTMENTS_2026, emailFor, KNOWN_EMAILS, placeholderEmail, ROLES_2026 } from "./officers-2026";

const COLORS = ["#1f4e8c", "#2a9d8f", "#b5654a", "#2a7a9b", "#b08a3e", "#3d5a80", "#4f8a8b", "#6a5d8a", "#8a5a2b", "#5c6b80"];

function signatureSvg(name: string, hue: number) {
  const parts = name.split(" ");
  const text = `${parts[0]![0]}. ${parts.slice(-1)[0]}`;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="110" viewBox="0 0 360 110">
<text x="12" y="70" font-family="Snell Roundhand, 'Brush Script MT', 'Segoe Script', cursive" font-size="46" fill="hsl(${hue},55%,22%)" transform="rotate(-4 180 55)">${text}</text>
<path d="M14 88 C 90 ${70 + (hue % 20)}, 200 100, 330 78" stroke="hsl(${hue},55%,22%)" stroke-width="2" fill="none" stroke-linecap="round"/>
</svg>`,
  );
}

/**
 * @param local  local development only: give everyone the demo password and a generated signature
 */
export async function importOfficers({ local = false, password = "" } = {}) {
  const hash = local && password ? await bcrypt.hash(password, 10) : null;
  const ids = new Map<string, string>();
  let createdPeople = 0;

  for (const [i, name] of allNames().entries()) {
    let user = await db.user.findFirst({ where: { name } });
    user ??= await db.user.findUnique({ where: { email: emailFor(name) } });
    user ??= await db.user.findUnique({ where: { email: placeholderEmail(name) } });
    if (!user) {
      user = await db.user.create({ data: { name, email: emailFor(name), passwordHash: hash } });
      createdPeople++;
    } else if (KNOWN_EMAILS[name] && user.email === placeholderEmail(name)) {
      // swap a placeholder for the real address once we know it (never overwrite one an admin set)
      user = await db.user.update({ where: { id: user.id }, data: { email: KNOWN_EMAILS[name] } });
    }
    if (local && !user.signatureKey) {
      const key = await putFile(`signatures/${user.id}/seed.svg`, signatureSvg(name, (i * 47) % 360), "image/svg+xml");
      await db.user.update({ where: { id: user.id }, data: { signatureKey: key, signatureAt: new Date() } });
    }
    ids.set(name, user.id);
  }
  const id = (name: string) => {
    const v = ids.get(name);
    if (!v) throw new Error(`Unknown person in officers list: ${name}`);
    return v;
  };

  let memberships = 0;
  for (const [i, d] of DEPARTMENTS_2026.entries()) {
    const dept = await db.department.upsert({
      where: { code: d.code },
      create: { code: d.code, name: d.name, color: COLORS[i % COLORS.length]! },
      update: { name: d.name, isActive: true },
    });
    for (const [name, position = "MEMBER"] of d.members) {
      const userId = id(name);
      const existing = await db.membership.findFirst({ where: { userId, departmentId: dept.id, isActive: true } });
      if (existing) {
        if (existing.position !== position) await db.membership.update({ where: { id: existing.id }, data: { position } });
      } else {
        await db.membership.create({ data: { userId, departmentId: dept.id, position, startDate: new Date("2026-01-01") } });
        memberships++;
      }
    }
  }

  for (const [key, names] of Object.entries(ROLES_2026)) {
    const role = await db.role.findUnique({ where: { key } });
    if (!role) continue;
    for (const name of names) {
      await db.userRole.upsert({
        where: { userId_roleId: { userId: id(name), roleId: role.id } },
        create: { userId: id(name), roleId: role.id },
        update: {},
      });
    }
  }

  for (const c of COMMITTEES_2026) {
    // reuse the default Finance/Programmes committees rather than creating a second one
    let committee = c.kind === "GENERAL"
      ? await db.committee.findUnique({ where: { name: c.name } })
      : await db.committee.findFirst({ where: { kind: c.kind } });
    committee ??= await db.committee.create({ data: { name: c.name, kind: c.kind, description: c.description } });
    for (const name of c.members) {
      await db.committeeMember.upsert({
        where: { committeeId_userId: { committeeId: committee.id, userId: id(name) } },
        create: { committeeId: committee.id, userId: id(name), isChair: name === c.chair },
        update: { isChair: name === c.chair },
      });
    }
  }

  return { people: allNames().length, createdPeople, departments: DEPARTMENTS_2026.length, memberships, ids };
}
