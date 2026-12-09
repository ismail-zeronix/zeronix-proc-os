import "server-only";
import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, ne, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { siteDb, siteSchema } from "@/db/site";
import { UserError } from "@/lib/user-error";
import { describeDevice } from "@/lib/webchat/device";
import { locateIp } from "@/lib/webchat/geo";
import { alertCheckout, closeCheckoutAlert } from "./checkout-alert";
import { ABANDON_AFTER_MIN, cartValue, isCartOffer, OFFER_DAYS, OFFER_LABEL, type CartOffer, type CartSyncInput } from "./carts-core";
import { readRecoveryToken, recoveryToken } from "./carts-token";
import { aedText, renderStoreEmail } from "./store-email-core";
import { sendStoreMail } from "./store-mail";

/**
 * Abandoned carts (2026-12-03). The site copies each browser's cart here as it changes (/api/site/cart); Website ›
 * Abandoned carts lists the ones nobody ordered and sends a reminder email, optionally with an offer, whose link puts
 * the cart back in their browser. The offer is kept on the cart row, so the link cannot be changed to ask for more.
 */

const S = siteSchema;
const secret = () => process.env.AUTH_SECRET || process.env.SITE_API_KEY || "zeronix-site";
const siteUrl = () => (process.env.SITE_PUBLIC_URL || "https://zeronixtech.com").replace(/\/+$/, "");

/** Saves what the browser has now. Empty fields never wipe details we already have; an ordered cart is left alone. */
export async function syncCart(input: CartSyncInput, meta: { customerId: number | null; ip: string }): Promise<void> {
  const [had] = await siteDb.select().from(S.siteCarts).where(eq(S.siteCarts.key, input.key));
  if (had?.orderNumber) return;
  const customer = meta.customerId ? (await siteDb.select().from(S.siteCustomers).where(eq(S.siteCustomers.id, meta.customerId)))[0] : null;
  const pick = (now: string, ...old: (string | undefined)[]) => now || old.find(Boolean) || "";
  const d = input.ua ? describeDevice(input.ua) : null;
  const geo = had?.country ? null : await locateIp(meta.ip).catch(() => null);
  const values = {
    customerId: meta.customerId ?? had?.customerId ?? null,
    email: pick(input.email.toLowerCase(), customer?.email, had?.email),
    name: pick(input.name, customer?.name, had?.name),
    phone: pick(input.phone, customer?.phone, had?.phone),
    items: input.items,
    itemCount: input.items.reduce((n, i) => n + i.qty, 0),
    total: cartValue(input.items),
    // once they have opened the checkout, the cart stays "reached checkout"
    stage: had?.stage === "checkout" ? ("checkout" as const) : input.stage,
    sessionKey: pick(input.sid, had?.sessionKey),
    chatVisitor: pick(input.visitor, had?.chatVisitor),
    device: d ? [d.type, d.model, d.os, d.browser].filter(Boolean).join(" · ") : (had?.device ?? ""),
    country: had?.country || geo?.country || "",
    city: had?.city || geo?.city || "",
    landing: pick(input.landing, had?.landing),
    referrer: pick(input.referrer, had?.referrer),
    utm: input.utm && Object.keys(input.utm).length ? input.utm : (had?.utm ?? null),
    lastPage: pick(input.page, had?.lastPage),
    // the checkout's "No reminder emails about this cart" box; left out = as it was
    noReminders: input.noReminders ?? had?.noReminders ?? false,
    // a cart they came back to is no longer hidden
    dismissedAt: null,
    updatedAt: new Date(),
  };
  const [saved] = had
    ? await siteDb.update(S.siteCarts).set(values).where(eq(S.siteCarts.id, had.id)).returning()
    : input.items.length
      ? await siteDb.insert(S.siteCarts).values({ key: input.key, ...values }).onConflictDoNothing().returning()
      : [];
  if (saved) await alertCheckout(saved, { asked: Boolean(input.asked), ip: meta.ip });
}

/** The cart of a website chat's visitor (the chat widget's browser id), for the card in the conversation. */
export async function cartOfVisitor(visitor: string) {
  if (!visitor) return null;
  const C = S.siteCarts;
  const [c] = await siteDb.select().from(C).where(and(eq(C.chatVisitor, visitor), sql`${C.itemCount} > 0`)).orderBy(desc(C.updatedAt)).limit(1);
  if (!c) return null;
  return { items: c.items.map((i) => ({ name: i.name, href: `${siteUrl()}${i.href}`, price: i.price, qty: i.qty })), total: c.total, stage: c.stage, orderNumber: c.orderNumber, registered: c.customerId !== null, updatedAt: c.updatedAt.toISOString() };
}

// ---------- the offer in a reminder, used at checkout ----------

/** The offer a reminder link carries, checked against the cart; throws a StoreProblem (409) when it can no longer be used. */
export async function offerFromToken(token: string): Promise<{ cartId: number; offer: CartOffer }> {
  // store.ts imports this file; loading it here only when needed keeps the two from importing each other at start
  const { StoreProblem } = await import("./store");
  const t = readRecoveryToken(token, secret());
  const [cart] = t ? await siteDb.select().from(S.siteCarts).where(eq(S.siteCarts.id, t.cartId)) : [];
  if (!cart || !isCartOffer(cart.offer) || !cart.offer) throw new StoreProblem("That offer has ended. We removed it: please check the total and place the order again.", 409);
  if (cart.offerUsedAt) throw new StoreProblem("That offer was already used on an order. We removed it: please check the total and place the order again.", 409);
  return { cartId: cart.id, offer: cart.offer };
}

/** The order came in: the cart is done (and its offer used, when the order took it). */
export async function markCartOrdered(key: string | undefined, offerCartId: number | null, number: string): Promise<{ visitor: string }> {
  const now = new Date();
  const done = [
    ...(offerCartId ? await siteDb.update(S.siteCarts).set({ offerUsedAt: now, orderNumber: number, orderedAt: now }).where(eq(S.siteCarts.id, offerCartId)).returning() : []),
    ...(key ? await siteDb.update(S.siteCarts).set({ orderNumber: number, orderedAt: now }).where(and(eq(S.siteCarts.key, key), eq(S.siteCarts.orderNumber, ""))).returning() : []),
  ];
  for (const c of done) await closeCheckoutAlert(c.id);
  // the browser that ordered, to find their chat
  return { visitor: done.at(-1)?.chatVisitor ?? "" };
}

/** The stop link in a reminder: no cart reminder goes to that email address again. Returns the address. */
export async function stopReminders(token: string): Promise<string> {
  const { StoreProblem } = await import("./store");
  const t = readRecoveryToken(token, secret(), Date.now(), "stop");
  const [cart] = t ? await siteDb.select().from(S.siteCarts).where(eq(S.siteCarts.id, t.cartId)) : [];
  if (!cart) throw new StoreProblem("This link is not complete. Reply to the email and we stop the reminders.", 400);
  await siteDb.update(S.siteCarts).set({ noReminders: true }).where(cart.email ? eq(S.siteCarts.email, cart.email) : eq(S.siteCarts.id, cart.id));
  return cart.email;
}

/** True when this email address said no to cart reminders (at checkout, or with a stop link). */
async function optedOut(email: string): Promise<boolean> {
  const [r] = await siteDb.select({ n: sql<number>`count(*)::int` }).from(S.siteCarts).where(and(eq(S.siteCarts.email, email), eq(S.siteCarts.noReminders, true)));
  return r.n > 0;
}

/** The cart behind a reminder link: its lines (to put back in the browser) and the offer, if it still holds. */
export async function recoverCart(token: string) {
  const { StoreProblem } = await import("./store");
  const t = readRecoveryToken(token, secret());
  if (!t) throw new StoreProblem("This link has expired. Your cart may still be on the device you used.", 410);
  const [cart] = await siteDb.select().from(S.siteCarts).where(eq(S.siteCarts.id, t.cartId));
  if (!cart) throw new StoreProblem("We could not find that cart.", 404);
  const offer = isCartOffer(cart.offer) && cart.offer && !cart.offerUsedAt ? cart.offer : "";
  return { items: cart.items, offer: offer ? { token, code: offer, label: OFFER_LABEL[offer], until: new Date(t.expiresAt).toISOString() } : null };
}

// ---------- Website › Abandoned carts ----------

export const CART_TABS = ["abandoned", "active", "recovered", "ordered", "dismissed"] as const;
export type CartTab = (typeof CART_TABS)[number];
export const CART_TAB_LABEL: Record<CartTab, string> = { abandoned: "Abandoned", active: "Shopping now", recovered: "Recovered", ordered: "Ordered", dismissed: "Dismissed" };
export const CART_WHO = ["all", "registered", "contact", "guest"] as const;
export type CartWho = (typeof CART_WHO)[number];
export const CART_WHO_LABEL: Record<CartWho, string> = { all: "Everyone", registered: "Registered", contact: "Guests with email", guest: "Anonymous guests" };

function tabWhere(tab: CartTab): SQL {
  const C = S.siteCarts;
  const since = new Date(Date.now() - ABANDON_AFTER_MIN * 60_000);
  const open = and(eq(C.orderNumber, ""), sql`${C.itemCount} > 0`);
  if (tab === "active") return and(open, isNull(C.dismissedAt), gte(C.updatedAt, since))!;
  if (tab === "abandoned") return and(open, isNull(C.dismissedAt), lt(C.updatedAt, since))!;
  if (tab === "dismissed") return and(open, isNotNull(C.dismissedAt))!;
  const reminded = sql`jsonb_array_length(${C.reminders}) > 0`;
  return tab === "recovered" ? and(ne(C.orderNumber, ""), reminded)! : and(ne(C.orderNumber, ""), sql`not (${reminded})`)!;
}

function whoWhere(who: CartWho): SQL | undefined {
  const C = S.siteCarts;
  if (who === "registered") return isNotNull(C.customerId);
  if (who === "contact") return and(isNull(C.customerId), ne(C.email, ""));
  if (who === "guest") return and(isNull(C.customerId), eq(C.email, ""));
  return undefined;
}

export async function cartCounts(who: CartWho): Promise<Record<CartTab, number>> {
  const counts = await Promise.all(CART_TABS.map((t) => siteDb.select({ n: sql<number>`count(*)::int` }).from(S.siteCarts).where(and(tabWhere(t), whoWhere(who)))));
  return Object.fromEntries(CART_TABS.map((t, i) => [t, counts[i][0].n])) as Record<CartTab, number>;
}

/** Abandoned value (AED with VAT) in the tab, for the header. */
export async function cartTabValue(tab: CartTab, who: CartWho): Promise<string> {
  const [r] = await siteDb.select({ value: sql<string>`coalesce(sum(${S.siteCarts.total}), 0)::text` }).from(S.siteCarts).where(and(tabWhere(tab), whoWhere(who)));
  return r.value;
}

export async function listCarts(tab: CartTab, who: CartWho, page: number, size: number) {
  const C = S.siteCarts;
  const rows = await siteDb
    .select({ cart: C, customerSince: S.siteCustomers.createdAt, lastLoginAt: S.siteCustomers.lastLoginAt, customerCompany: S.siteCustomers.company })
    .from(C)
    .leftJoin(S.siteCustomers, eq(S.siteCustomers.id, C.customerId))
    .where(and(tabWhere(tab), whoWhere(who)))
    .orderBy(desc(tab === "recovered" || tab === "ordered" ? C.orderedAt : C.updatedAt))
    .limit(size + 1)
    .offset((page - 1) * size);
  // their website chat, found by the chat widget's browser id (main database)
  const visitors = [...new Set(rows.map((r) => r.cart.chatVisitor).filter(Boolean))];
  const chats = visitors.length
    ? await db
        .select({ id: schema.webChats.id, visitorKey: schema.webChats.visitorKey })
        .from(schema.webChats)
        .where(inArray(schema.webChats.visitorKey, visitors))
        .orderBy(desc(schema.webChats.createdAt))
    : [];
  const chatOf = new Map<string, number>();
  for (const c of chats) if (c.visitorKey && !chatOf.has(c.visitorKey)) chatOf.set(c.visitorKey, c.id);
  return {
    rows: rows.slice(0, size).map((r) => ({ ...r.cart, customerSince: r.customerSince, lastLoginAt: r.lastLoginAt, company: r.customerCompany ?? "", chatId: chatOf.get(r.cart.chatVisitor) ?? null })),
    more: rows.length > size,
  };
}

export type CartRow = Awaited<ReturnType<typeof listCarts>>["rows"][number];

export async function dismissCart(id: number, dismissed: boolean) {
  await siteDb.update(S.siteCarts).set({ dismissedAt: dismissed ? new Date() : null }).where(eq(S.siteCarts.id, id));
  if (dismissed) await closeCheckoutAlert(id);
}

/** The reminder email as it goes out: the admin's words, the cart, and a button that puts it back in their browser. */
function reminderEmail(cart: typeof S.siteCarts.$inferSelect, offer: CartOffer, subject: string, message: string, link: string, stop: string) {
  const items = cart.items.map((i) => ({ name: i.name, detail: `Qty ${i.qty}`, amount: aedText((Number(i.price) * i.qty).toFixed(2)) }));
  return {
    subject,
    ...renderStoreEmail(
      {
        preheader: offer ? `${OFFER_LABEL[offer]} on your Zeronix Tech order, for ${OFFER_DAYS} days.` : "Your cart on zeronixtech.com is saved.",
        title: offer ? `${OFFER_LABEL[offer]} on your cart` : "Your cart is saved",
        paragraphs: message.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean),
        items,
        totals: [{ label: offer && offer !== "free-delivery" ? `Total before your ${OFFER_LABEL[offer]}` : "Total", value: aedText(cart.total), strong: true }],
        button: { label: "Complete my order", href: link },
        closing: `This link works for ${OFFER_DAYS} days. You are getting this email because you started an order on zeronixtech.com. We send at most a reminder or two about a cart.`,
        unsubscribe: { label: "No more cart reminders, please", href: stop },
      },
      siteUrl(),
    ),
  };
}

/** Sends the reminder now (from the store mailbox) and notes it on the cart, with the offer the link now carries. */
export async function sendCartReminder(id: number, offer: CartOffer, subject: string, message: string, userId: number): Promise<void> {
  const [cart] = await siteDb.select().from(S.siteCarts).where(eq(S.siteCarts.id, id));
  if (!cart) throw new UserError("That cart is gone.");
  if (!cart.email) throw new UserError("This visitor left no email address.");
  if (cart.orderNumber) throw new UserError(`This cart was already ordered (${cart.orderNumber}).`);
  if (!subject.trim() || !message.trim()) throw new UserError("Write a subject and a message.");
  if (cart.noReminders || (await optedOut(cart.email))) throw new UserError("They asked for no reminder emails about their cart.");
  const { getStore } = await import("./store");
  const store = await getStore();
  const link = `${siteUrl()}/cart?recover=${encodeURIComponent(recoveryToken(cart.id, Date.now() + OFFER_DAYS * 86400_000, secret()))}`;
  const stop = `${siteUrl()}/cart?stop=${encodeURIComponent(recoveryToken(cart.id, Date.now() + 365 * 86400_000, secret(), "stop"))}`;
  try {
    await sendStoreMail(store, { to: cart.email, ...reminderEmail(cart, offer, subject.trim(), message.trim(), link, stop) });
  } catch (e) {
    throw new UserError(`The email did not go: ${(e as Error).message}`);
  }
  await siteDb
    .update(S.siteCarts)
    .set({ offer, offerUsedAt: null, reminders: [...cart.reminders, { at: new Date().toISOString(), by: userId, to: cart.email, offer, subject: subject.trim() }] })
    .where(eq(S.siteCarts.id, id));
  await closeCheckoutAlert(id);
}

/** Names of the users who sent reminders (main database). */
export async function senderNames(ids: number[]): Promise<Map<number, string>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Abandoned carts from the last 14 days with an email and no reminder yet: the sidebar badge. */
export async function remindableCount(): Promise<number> {
  const C = S.siteCarts;
  const [r] = await siteDb
    .select({ n: sql<number>`count(*)::int` })
    .from(C)
    .where(and(tabWhere("abandoned"), ne(C.email, ""), sql`jsonb_array_length(${C.reminders}) = 0`, gte(C.updatedAt, new Date(Date.now() - 14 * 86400_000))));
  return r.n;
}

