import "server-only";
import { eq } from "drizzle-orm";
import nodemailer from "nodemailer";
import { db, schema } from "@/db";
import { decryptSecret } from "@/lib/crypto";
import { mailServer } from "@/lib/mail/config";
import type { StoreSettings } from "./store-core";

/**
 * Shop emails (sign-in codes, order confirmations, new-order notices), sent through the mailbox of the portal user
 * chosen in Website › Settings › Store: the same Hostinger SMTP the Mail app uses, from "Zeronix Tech". The branded
 * HTML comes from store-email-core.ts, always with a plain-text part.
 */
export async function sendStoreMail(store: StoreSettings, mail: { to: string; subject: string; text: string; html?: string }): Promise<void> {
  if (!store.mailUserId) throw new Error("No store mailbox is set (Website › Settings › Store)");
  const [acc] = await db.select().from(schema.mailAccounts).where(eq(schema.mailAccounts.userId, store.mailUserId));
  if (!acc || !acc.enabled) throw new Error("The store mailbox is not connected or is paused (Mail app)");
  const { smtpHost, smtpPort } = mailServer();
  const transport = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: { user: acc.imapUser, pass: decryptSecret(acc.passwordEnc) },
    connectionTimeout: 20_000,
    socketTimeout: 30_000,
  });
  try {
    await transport.sendMail({ from: { name: "Zeronix Tech", address: acc.imapUser }, to: mail.to, subject: mail.subject, text: mail.text, ...(mail.html ? { html: mail.html } : {}) });
  } finally {
    transport.close();
  }
}

/**
 * Whether sign-in codes can go out: a store mailbox is chosen, connected and not paused. Without one the checkout takes
 * orders without signing in, so a mailbox setting can never close the shop.
 */
export async function canSignIn(store: StoreSettings): Promise<boolean> {
  if (!store.mailUserId) return false;
  const [acc] = await db.select({ enabled: schema.mailAccounts.enabled }).from(schema.mailAccounts).where(eq(schema.mailAccounts.userId, store.mailUserId));
  return acc?.enabled === true;
}

/** Portal users with a connected mailbox, for the "send store emails from" choice. */
export async function storeMailboxes() {
  return db
    .select({ userId: schema.mailAccounts.userId, email: schema.mailAccounts.imapUser, name: schema.users.name })
    .from(schema.mailAccounts)
    .innerJoin(schema.users, eq(schema.users.id, schema.mailAccounts.userId))
    .where(eq(schema.mailAccounts.enabled, true));
}
