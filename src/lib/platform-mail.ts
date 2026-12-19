import "server-only";
import nodemailer, { type SendMailOptions } from "nodemailer";
import { PRODUCT } from "@/lib/product";

/**
 * The platform's own mailbox (no-reply@zidran.com): invitations, "forgot password" links, trial requests and
 * payment reminders. Set on the server in .env.saas:
 *   PLATFORM_SMTP_HOST, PLATFORM_SMTP_PORT (465 = TLS from the start, else STARTTLS when offered),
 *   PLATFORM_SMTP_USER, PLATFORM_SMTP_PASS (both empty = no sign-in, e.g. a local test mail catcher),
 *   PLATFORM_MAIL_FROM ("Zidran <no-reply@zidran.com>").
 * Without a host nothing is sent and the callers fall back: links are shown to copy, "Forgot password?" is hidden.
 */
function config() {
  const host = process.env.PLATFORM_SMTP_HOST?.trim();
  const from = process.env.PLATFORM_MAIL_FROM?.trim() || process.env.PLATFORM_SMTP_USER?.trim();
  if (!host || !from) return null;
  return {
    host,
    port: Number(process.env.PLATFORM_SMTP_PORT) || 465,
    user: process.env.PLATFORM_SMTP_USER?.trim() || "",
    pass: process.env.PLATFORM_SMTP_PASS ?? "",
    from,
  };
}

/** True when the platform mailbox is set up, so emails will actually go out. */
export function platformMailReady(): boolean {
  return config() !== null;
}

export interface PlatformMail {
  to: string;
  subject: string;
  /** The message as short paragraphs (plain text; links are given separately). */
  lines: string[];
  /** One main link, shown as a button (and written out in the plain-text part). */
  button?: { label: string; url: string };
  /** Small print under the button, e.g. how long a link works. */
  note?: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The plain and HTML parts of a platform email: one column, the product name, a button, small print. */
/** The logo at the top of every platform email: the PNG on the app's own address (emails cannot use SVG), else the name. */
function mailLogo(): string {
  const base = (process.env.APP_PUBLIC_URL ?? "").replace(/\/+$/, "");
  const name = `<span style="font-weight:700;font-size:18px;color:#0b1531">${esc(PRODUCT.name)}</span>`;
  return base.startsWith("https://") ? `<img src="${esc(base)}/brand/zidran.png" width="120" height="35" alt="${esc(PRODUCT.name)}" style="display:block;border:0;width:120px;height:35px">` : name;
}

export function renderPlatformMail(m: PlatformMail): { text: string; html: string } {
  const text = [...m.lines, ...(m.button ? [`${m.button.label}: ${m.button.url}`] : []), ...(m.note ? [m.note] : []), `${PRODUCT.name}`].join("\n\n");
  const paragraphs = m.lines.map((l) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.5;color:#1f2937">${esc(l)}</p>`).join("");
  const button = m.button
    ? `<p style="margin:22px 0"><a href="${esc(m.button.url)}" style="display:inline-block;background:#245bff;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:11px 20px;border-radius:8px">${esc(m.button.label)}</a></p>` +
      `<p style="margin:0 0 14px;font-size:12px;line-height:1.5;color:#6b7280;word-break:break-all">Or open this link: ${esc(m.button.url)}</p>`
    : "";
  const note = m.note ? `<p style="margin:0 0 14px;font-size:12px;line-height:1.5;color:#6b7280">${esc(m.note)}</p>` : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;padding:28px">
<tr><td><div style="margin-bottom:20px">${mailLogo()}</div>${paragraphs}${button}${note}</td></tr>
</table>
<p style="font-size:11px;color:#9ca3af;margin:14px 0 0">Sent by ${PRODUCT.name}. This mailbox is not read; reply to the person who invited you or to your company's admin.</p>
</td></tr></table></body></html>`;
  return { text, html };
}

type Address = string | { name: string; address: string };

/**
 * Sends one email from the platform's mailbox. `fromName` puts a company's name on it (the address stays the platform's),
 * `replyTo` is who an answer goes to. Returns false when the mailbox is not set up or the send failed (logged, never
 * thrown): the caller always has a fallback, such as showing the link to copy.
 */
export async function sendMail(m: { to: Address | Address[]; cc?: Address[]; bcc?: Address[]; subject: string; html: string; text?: string; fromName?: string; replyTo?: Address; attachments?: SendMailOptions["attachments"] }): Promise<boolean> {
  const c = config();
  if (!c) return false;
  const transport = nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.port === 465,
    ...(c.user ? { auth: { user: c.user, pass: c.pass } } : {}),
    connectionTimeout: 20_000,
    socketTimeout: 30_000,
  });
  try {
    const { fromName, ...mail } = m;
    const address = /<([^>]+)>/.exec(c.from)?.[1] ?? c.from;
    await transport.sendMail({ ...mail, from: fromName ? { name: fromName, address } : c.from });
    return true;
  } catch (e) {
    console.error("[platform-mail] send failed:", (e as Error).message);
    return false;
  } finally {
    transport.close();
  }
}

/** Sends one of the platform's own emails (invitation, password link, trial, reminder) in the product's look. */
export async function sendPlatformMail(m: PlatformMail): Promise<boolean> {
  return sendMail({ to: m.to, subject: m.subject, ...renderPlatformMail(m) });
}
