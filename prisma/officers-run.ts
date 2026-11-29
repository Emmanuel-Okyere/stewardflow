/**
 * Adds the 2026 departments and officers to any database (e.g. production after the Setup page).
 * No passwords are set: update each person's email in Members, then send their invite.
 * Run: npm run db:officers
 */
import { ensureDefaults } from "../src/lib/defaults";
import { ensurePlanningSetup } from "./planning-demo";
import { importOfficers } from "./import-officers";

(async () => {
  await ensureDefaults();
  await ensurePlanningSetup();
  const r = await importOfficers();
  console.log(`${r.departments} departments · ${r.people} people (${r.createdPeople} new) · ${r.memberships} new department places`);
  console.log("Next: Members → update emails → Send invitation. Set each department's Elder in Charge in Departments.");
  setTimeout(() => process.exit(0), 500);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
