/**
 * Adds planning to an existing database: Analytics access for treasurer/auditor/pastor/first elder,
 * the Finance and Programmes committees, and (with --demo) sample cycles, plans and reports.
 * Run: npm run db:upgrade-planning -- --demo
 */
import { ensurePlanningSetup, seedPlanningDemo } from "./planning-demo";

const demo = process.argv.includes("--demo");
if (demo && !(process.env.DATABASE_URL ?? "").startsWith("file:") && !process.argv.includes("--force")) {
  console.error("Refusing to add demo data to a non-local database (add --force for a staging database).");
  process.exit(1);
}

(demo ? seedPlanningDemo() : ensurePlanningSetup())
  .then(() => {
    console.log("Planning ready");
    setTimeout(() => process.exit(0), 500);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
