import "server-only";
import crypto from "crypto";
import { db } from "./db";
import { appUrl, button, esc } from "./mail";
import { notify } from "./notify";
import { getOrg } from "./org";

/** Emails and texts a member the link to set up their account (valid 14 days) */
export async function sendInvite(userId: string) {
  const token = crypto.randomBytes(24).toString("base64url");
  const u = await db.user.update({
    where: { id: userId },
    data: { inviteToken: token, inviteExpires: new Date(Date.now() + 14 * 86400_000) },
  });
  const org = await getOrg();
  const link = appUrl(`/onboard/${token}`);
  await notify([
    {
      userId: u.id,
      kind: "invite",
      subject: `You're invited to ${org?.name ?? "StewardFlow"}`,
      sms: `Hello ${u.name.split(" ")[0]}, you've been added to StewardFlow. Set your password and signature here (valid 14 days): ${link}`,
      html: `<p>Hello ${esc(u.name)},</p>
<p>You have been added to <b>${esc(org?.name ?? "your church")}</b> on StewardFlow, where we raise and approve requisitions, income records and other requests.</p>
<p>Set your password and add your signature to get started. The link is valid for 14 days.</p>
<p style="margin-top:24px">${button(link, "Set up my account")}</p>`,
    },
  ]);
  return token;
}
