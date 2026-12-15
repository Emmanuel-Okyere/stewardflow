/**
 * Seeds Awoshie SDA Church with its 2026 departments and officers.
 * Local development only (DATABASE_URL="file:…"): everyone gets the demo password and a generated
 * signature so approvals can be tried out. Production starts from the /setup page and then
 * `npm run db:officers` instead (no passwords; send invites once real emails are in).
 *
 * Run: npm run setup   (fresh local database)   or   npm run db:seed
 */
import { db } from "../src/lib/db";
import { ensureDefaults } from "../src/lib/defaults";
import { ensurePlanningSetup } from "./planning-demo";
import { importOfficers } from "./import-officers";
import { emailFor } from "./officers-2026";

const PASSWORD = "Steward@2026";
const ADMIN = "Emmanuel Gyateng";

async function main() {
  // local = a SQLite file, or a Postgres server on this computer (never a hosted database)
  const url = process.env.DATABASE_URL ?? "";
  const local = url.startsWith("file:") || /^postgres(ql)?:\/\/([^@/]*@)?(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//.test(url);
  if (!local && !process.argv.includes("--force")) {
    console.error("Refusing to seed a non-local database. Production starts from the /setup page, then `npm run db:officers`.");
    console.error("For a staging database, run: npm run db:seed -- --force");
    process.exit(1);
  }

  console.log("Seeding Awoshie SDA Church (2026 officers)…");
  await db.organization.upsert({
    where: { id: "org" },
    create: {
      name: "Awoshie Seventh-day Adventist Church",
      shortName: "Awoshie SDA",
      tagline: "Faithful stewardship, transparent approvals.",
      address: "Awoshie, Accra – Ghana",
      letterhead: "ACCRA CITY CONFERENCE OF S.D.A\nODORKOR DISTRICT\nAWOSHIE",
      currency: "GHS",
      lineManagerLabel: "Elder in Charge",
    },
    update: {},
  });
  await ensureDefaults();
  await ensurePlanningSetup();

  const r = await importOfficers({ local, password: PASSWORD });
  const adminRole = await db.role.findUniqueOrThrow({ where: { key: "ADMIN" } });
  const adminId = r.ids.get(ADMIN)!;
  await db.userRole.upsert({
    where: { userId_roleId: { userId: adminId, roleId: adminRole.id } },
    create: { userId: adminId, roleId: adminRole.id },
    update: {},
  });

  console.log(`${r.departments} departments · ${r.people} people (${r.createdPeople} new) · ${r.memberships} new department places`);
  console.log("Elders in Charge aren't in the list: set them in Departments or Church year.");
  if (local) console.log(`\nSign in as ${emailFor(ADMIN)} / ${PASSWORD} (administrator). Everyone else uses the same password locally.`);
}

main()
  .then(() => setTimeout(() => process.exit(0), 500))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
