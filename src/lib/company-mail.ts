import "server-only";
import { eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { orgPlan } from "@/lib/access/plan";
import { getBrand, getLogo } from "@/lib/brand";
import { currentOrgId } from "@/lib/org";
import { platformMailReady, sendMail } from "@/lib/platform-mail";
import { textToHtml, type Recipient } from "@/lib/recipients";
import { getSettings } from "@/lib/settings";
import { signatureHtml, signatureText } from "@/lib/signature";
import { UserError } from "@/lib/user-error";

/**
 * Emails a company sends to its own customers and suppliers (a quote, an invoice). They leave from the platform's
 * mailbox under the company's name, and replies go to the company's reply address or, without one, to the person who sent it. Every send is in mail_sent_log, which also
 * holds the daily limit per company.
 */
export interface CompanyMail {
  sender: { id: number; name: string; email: string };
  to: Recipient[];
  cc?: Recipient[];
  subject: string;
  /** What the person typed. */
  body: string;
  files: { filename: string; content: Buffer; contentType: string }[];
  /** The paper it carries, kept with the send. */
  about?: { docType: string; docId: number };
}

const LOGO_CID = "company-logo";
/** What the platform gave this company, else the limit of the whole install. */
const dailyLimit = async () => (await orgPlan(await currentOrgId())).emailsPerDay ?? (Number(process.env.MAIL_DAILY_LIMIT) || 200);

/** How many people this company has emailed in the last 24 hours. */
async function recipientsToday(): Promise<number> {
  const since = new Date(Date.now() - 24 * 3600_000);
  const [row] = await db
    .select({ n: sql<number>`coalesce(sum(${schema.mailSentLog.recipients}), 0)::int` })
    .from(schema.mailSentLog)
    .where(gte(schema.mailSentLog.sentAt, since));
  return row?.n ?? 0;
}

export async function sendCompanyMail(mail: CompanyMail): Promise<void> {
  if (!platformMailReady()) throw new UserError("Email is not set up yet. Download the PDF and send it yourself for now.");
  const settings = await getSettings();
  // a copy for the company's own records, unless it already goes there
  const already = new Set([...mail.to, ...(mail.cc ?? [])].map((r) => r.email.toLowerCase()));
  const copy = settings.mail_copy_to && !already.has(settings.mail_copy_to.toLowerCase()) ? [{ name: "", email: settings.mail_copy_to }] : [];
  const people = [...mail.to, ...(mail.cc ?? []), ...copy];
  const limit = await dailyLimit();
  const used = await recipientsToday();
  if (used + people.length > limit) throw new UserError(`Daily limit reached: ${used} of ${limit} recipients used in the last 24 hours.`);

  const [brand, logo, [profile]] = await Promise.all([
    getBrand(),
    getLogo(),
    db.select({ jobTitle: schema.users.jobTitle, phone: schema.users.phone, mobile: schema.users.mobile }).from(schema.users).where(eq(schema.users.id, mail.sender.id)),
  ]);
  const person = { name: mail.sender.name, email: mail.sender.email, jobTitle: profile?.jobTitle ?? "", phone: profile?.phone ?? "", mobile: profile?.mobile ?? "" };
  const ext = logo?.mime === "image/jpeg" ? "jpg" : logo?.mime === "image/webp" ? "webp" : "png";
  const fmt = (r: Recipient) => ({ name: r.name, address: r.email });
  const sent = await sendMail({
    fromName: brand.company || mail.sender.name,
    replyTo: settings.mail_reply_to ? { name: brand.company || mail.sender.name, address: settings.mail_reply_to } : { name: mail.sender.name, address: mail.sender.email },
    to: mail.to.map(fmt),
    cc: (mail.cc ?? []).map(fmt),
    bcc: copy.map(fmt),
    subject: mail.subject,
    text: [mail.body.trimEnd(), "", signatureText(brand, person)].join("\n"),
    html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222222">${textToHtml(mail.body)}</div>${signatureHtml(brand, person, logo ? `cid:${LOGO_CID}` : "")}`,
    attachments: [
      ...(logo ? [{ filename: `logo.${ext}`, content: logo.data, contentType: logo.mime, cid: LOGO_CID, contentDisposition: "inline" as const }] : []),
      ...mail.files,
    ],
  });
  if (!sent) throw new UserError("The email could not be sent. Nothing left; try again in a moment.");
  await db.insert(schema.mailSentLog).values({
    userId: mail.sender.id,
    toAddresses: [...mail.to, ...(mail.cc ?? [])].map((r) => r.email).join(", ").slice(0, 2000),
    subject: mail.subject.slice(0, 500),
    recipients: people.length,
    ...(mail.about ?? {}),
  });
}
