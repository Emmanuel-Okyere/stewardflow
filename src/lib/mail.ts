import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

/**
 * Outgoing email over SMTP (Gmail, Workspace, or any provider) – same setup as Face2Face.
 * Configure SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / MAIL_FROM.
 * When they're missing, messages are only recorded in the in-app outbox.
 */
export function mailEnabled() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

let transport: Transporter | null = null;
function mailer() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 465);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465, // 587 upgrades with STARTTLS
      requireTLS: port === 587,
      // Gmail shows app passwords as "abcd efgh ijkl mnop"; the spaces aren't part of it.
      auth: {
        user: process.env.SMTP_USER,
        pass: /gmail\.com$/i.test(process.env.SMTP_HOST || "") ? process.env.SMTP_PASS?.replace(/\s+/g, "") : process.env.SMTP_PASS,
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transport;
}

export type MailResult = { ok: true; id?: string } | { ok: false; error: string; retry: boolean };

export async function sendMail(to: string, subject: string, html: string, text: string): Promise<MailResult> {
  if (!mailEnabled()) return { ok: false, error: "Email isn't set up", retry: false };
  try {
    const info = await mailer().sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html });
    return { ok: true, id: info.messageId };
  } catch (e) {
    const err = e as Error & { responseCode?: number };
    // 5xx SMTP replies are permanent (bad address, auth); everything else is worth retrying
    return { ok: false, error: err.message.slice(0, 300), retry: !(err.responseCode && err.responseCode >= 500) };
  }
}

/**
 * Where links point. Never derived from the request's Host header, so a forged
 * header can't put another domain in an approval or invitation link.
 */
export const appUrl = (p: string) =>
  `${(process.env.APP_ORIGIN || process.env.APP_URL || "http://localhost:3100").replace(/\/$/, "")}${p}`;

export function button(href: string, label: string) {
  return `<a href="${esc(href)}" style="display:inline-block;background:linear-gradient(90deg,#1f4e8c,#2a9d8f);background-color:#1f6283;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600">${esc(label)}</a>`;
}

export function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function layout(orgName: string, title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#f3f6f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#18212f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
<tr><td style="background:#0f2338;background-image:linear-gradient(120deg,#0f2338,#1f4e8c 60%,#2a9d8f);padding:22px 28px;color:#fff">
<div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;opacity:.8">${esc(orgName)}</div>
<div style="font-size:20px;font-weight:700;margin-top:4px">${esc(title)}</div></td></tr>
<tr><td style="padding:28px;font-size:15px;line-height:1.6">${body}</td></tr>
<tr><td style="padding:16px 28px;background:#f7fafc;color:#6b7280;font-size:12px">Sent by StewardFlow for ${esc(orgName)}. You can turn off email or SMS alerts in My profile.</td></tr>
</table></td></tr></table></body></html>`;
}

/** Plain-text alternative so mail clients (and spam filters) get a text part */
export function htmlToText(html: string) {
  return html
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, "$2: $1")
    .replace(/<\/(p|tr|blockquote|div)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}
