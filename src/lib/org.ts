import { cache } from "react";
import { db } from "./db";

export const getOrg = cache(async () => db.organization.findUnique({ where: { id: "org" } }));

export async function requireOrg() {
  const org = await getOrg();
  return (
    org ?? {
      id: "org",
      name: "Your Church",
      shortName: null,
      tagline: null,
      address: null,
      phone: null,
      email: null,
      logoKey: null,
      currency: "GHS",
      lineManagerLabel: "Elder in Charge",
      yearStartMonth: 1,
      phoneCountry: "GH",
      letterhead: null,
      voucherLimit: 100,
      sdaThreshold: 5000,
      receiptPrompt: 3000,
      twoStepNew: false,
      smsOn: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
  );
}
