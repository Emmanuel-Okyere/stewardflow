// Rescue: switch off two-step sign-in for one person, e.g. the only administrator lost their phone and backup codes.
//   node --env-file=.env scripts/reset-two-step.mjs someone@example.com
import { PrismaClient } from "@prisma/client";
const email = process.argv[2]?.trim().toLowerCase();
const db = new PrismaClient();
const u = email && (await db.user.findUnique({ where: { email } }));
if (!u) {
  console.log(email ? `No member with the email ${email}` : "Add the member's email after the command");
  process.exitCode = 1;
} else {
  await db.user.update({
    where: { id: u.id },
    data: { twoStep: false, twoStepAt: null, totpSecret: null, totpLastStep: null, backupCodes: "", twoStepFails: 0, twoStepLockedUntil: null },
  });
  await db.trustedDevice.deleteMany({ where: { userId: u.id } });
  console.log(`Two-step sign-in is off for ${u.name}`);
}
await db.$disconnect();
