import "server-only";
import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { CONTRACT_VERSION } from "./contract";
import { DELIVERY_DEFAULTS, deliveryFee, effectivePrice, orderNumber, orderTotals, paymentsFrom, STORE_DEFAULTS, UNPAID_AFTER, type CheckoutInput, type OrderAddress, type OrderLine, type OrderStatus, type SavedAddress, type SiteAddress, type StoreSettings } from "./store-core";
import { nomodCheckoutBody, returnUrl } from "./nomod-core";
import { createCheckout, getCheckout, NomodError, nomodConfigured } from "./nomod";
import { loginCodeEmail, MAIL_STATUSES, orderPlacedEmail, orderStatusEmail, requestReceivedEmail, staffOrderEmail, staffRequestEmail, type MailOrder, type MailRequest, type MailStatus } from "./store-email-core";
import { canSignIn, sendStoreMail } from "./store-mail";
import { applyCartOffer, OFFER_LABEL, type CartOffer } from "./carts-core";
import { markCartOrdered, offerFromToken } from "./carts";
import { alertOrder, alertRequest, alertUnpaid, closeOrderAlert } from "./checkout-alert";
import { startSession } from "./customer-sessions";
import { orderDelivered } from "./reviews";

export { customerFromToken } from "./customer-sessions";

/**
 * The shop (S.3): store settings, orders priced from the database, and customers who sign in with an email code (their
 * sessions are in customer-sessions.ts). An order needs a signed-in customer (owner 2026-12-08). Only the Website app and /api/site/* use this.
 */

const S = siteSchema;

// ---------- settings ----------

export async function getStore(): Promise<StoreSettings> {
  const [row] = await siteDb.select().from(S.siteSettings).where(eq(S.siteSettings.key, "store"));
  const saved = (row?.value as Partial<StoreSettings> | undefined) ?? {};
  return { ...STORE_DEFAULTS, ...saved, delivery: { ...DELIVERY_DEFAULTS, ...saved.delivery } };
}

export async function saveStore(value: StoreSettings, userId: number) {
  const v = value as unknown as Record<string, unknown>;
  await siteDb
    .insert(S.siteSettings)
    .values({ key: "store", value: v, updatedBy: userId })
    .onConflictDoUpdate({ target: S.siteSettings.key, set: { value: v, updatedBy: userId, updatedAt: new Date() } });
}

/** What the site may show: payment options, bank details, the delivery note and charges (never the mailbox). The /shipping page reads the charges too. */
export async function publicStore() {
  const s = await getStore();
  // online payment is only offered while Nomod is connected (NOMOD_API_KEY)
  const payments = s.payments.filter((p) => p !== "card" || nomodConfigured());
  return {
    contract: CONTRACT_VERSION,
    payments: payments.length ? payments : ["request" as const],
    bankDetails: s.bankDetails,
    deliveryNote: s.deliveryNote,
    delivery: s.delivery,
    signIn: await canSignIn(s),
    uaeOnlyPayments: s.uaeOnlyPayments,
    abroadWhatsApp: s.abroadWhatsApp,
  };
}

// ---------- sign-in codes ----------

const codeHash = (email: string, code: string) => createHash("sha256").update(`${email}:${code}:${process.env.AUTH_SECRET ?? ""}`).digest("hex");

export class StoreProblem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** Emails a 6-digit code. At most 3 codes an email in 15 minutes. */
export async function sendLoginCode(rawEmail: string): Promise<void> {
  const email = rawEmail.trim().toLowerCase();
  const store = await getStore();
  if (!(await canSignIn(store))) throw new StoreProblem("Signing in is not available right now. Please call or WhatsApp us.", 503);
  const [{ n }] = await siteDb
    .select({ n: sql<number>`count(*)::int` })
    .from(S.siteLoginCodes)
    .where(and(eq(S.siteLoginCodes.email, email), gt(S.siteLoginCodes.createdAt, new Date(Date.now() - 15 * 60_000))));
  if (n >= 3) throw new StoreProblem("We sent several codes already. Please use the latest one, or try again in 15 minutes.", 429);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await siteDb.insert(S.siteLoginCodes).values({ email, codeHash: codeHash(email, code), expiresAt: new Date(Date.now() + 10 * 60_000) });
  await sendStoreMail(store, { to: email, ...loginCodeEmail(code, siteUrl()) });
}

/** Checks the newest unused code (5 tries); on success the customer exists and a token is returned. */
export async function verifyLoginCode(rawEmail: string, code: string, from: { ip: string; ua: string }): Promise<{ token: string; customerId: number; isNew: boolean }> {
  const email = rawEmail.trim().toLowerCase();
  const [row] = await siteDb
    .select()
    .from(S.siteLoginCodes)
    .where(and(eq(S.siteLoginCodes.email, email), isNull(S.siteLoginCodes.usedAt), gt(S.siteLoginCodes.expiresAt, new Date())))
    .orderBy(desc(S.siteLoginCodes.createdAt))
    .limit(1);
  if (!row || row.tries >= 5) throw new StoreProblem("That code has expired. Ask for a new one.");
  const ok = timingSafeEqual(Buffer.from(row.codeHash), Buffer.from(codeHash(email, code.trim())));
  if (!ok) {
    await siteDb.update(S.siteLoginCodes).set({ tries: row.tries + 1 }).where(eq(S.siteLoginCodes.id, row.id));
    throw new StoreProblem(row.tries + 1 >= 5 ? "Too many wrong tries. Ask for a new code." : "That code is not right. Check the email and try again.");
  }
  await siteDb.update(S.siteLoginCodes).set({ usedAt: new Date() }).where(eq(S.siteLoginCodes.id, row.id));
  const [customer] = await siteDb
    .insert(S.siteCustomers)
    .values({ email, lastLoginAt: new Date() })
    .onConflictDoUpdate({ target: S.siteCustomers.email, set: { lastLoginAt: new Date() } })
    // xmax = 0 on the returned row: it was inserted, not updated (their first sign-in, so a new account)
    .returning({ id: S.siteCustomers.id, isNew: sql<boolean>`(xmax = 0)` });
  return { token: await startSession(customer.id, from), customerId: customer.id, isNew: Boolean(customer.isNew) };
}

// ---------- customers ----------

export async function getCustomer(id: number) {
  const [c] = await siteDb.select().from(S.siteCustomers).where(eq(S.siteCustomers.id, id));
  return c ?? null;
}

/** The address book, or the one older address as a book of one (customers from before 2026-11-29). */
/** An address as stored (the emirate was checked against the list when it was saved). */
export type BookAddress = Omit<SavedAddress, "emirate"> & { emirate: string };

export function addressBook(c: { address: { emirate: string; area: string; street: string }; addresses: BookAddress[] }): BookAddress[] {
  if (c.addresses.length) return c.addresses;
  const a = c.address;
  return a.emirate ? [{ id: "a1", label: "Address", emirate: a.emirate, area: a.area, street: a.street, isDefault: true }] : [];
}

export async function updateCustomer(id: number, v: { name: string; phone: string; company: string; trn: string; address?: SiteAddress; addresses?: BookAddress[]; country?: string }) {
  const set: Partial<typeof S.siteCustomers.$inferInsert> = { name: v.name, phone: v.phone, company: v.company, trn: v.trn };
  if (v.country !== undefined) set.country = v.country;
  if (v.addresses) {
    // exactly one default (the first when none is marked), and the old single address follows it
    const book = v.addresses.map((a, i) => ({ ...a, isDefault: v.addresses!.some((x) => x.isDefault) ? a.isDefault : i === 0 }));
    let seen = false;
    for (const a of book) if (a.isDefault) a.isDefault = seen ? false : (seen = true);
    const d = book.find((a) => a.isDefault);
    set.addresses = book;
    set.address = d ? { emirate: d.emirate, area: d.area, street: d.street } : { emirate: "", area: "", street: "" };
  } else if (v.address) set.address = v.address;
  await siteDb.update(S.siteCustomers).set(set).where(eq(S.siteCustomers.id, id));
}

/**
 * A signed-in customer's orders, and (owner 2026-12-13) the orders they placed as a guest with the same email. Signing in
 * is by a code sent to that email, so the address is proven.
 */
export async function customerOrders(customerId: number, email: string) {
  return siteDb
    .select({ number: S.siteOrders.number, status: S.siteOrders.status, total: S.siteOrders.total, items: S.siteOrders.items, payment: S.siteOrders.payment, createdAt: S.siteOrders.createdAt })
    .from(S.siteOrders)
    .where(or(eq(S.siteOrders.customerId, customerId), and(isNull(S.siteOrders.customerId), sql`lower(${S.siteOrders.email}) = ${email.trim().toLowerCase()}`)))
    .orderBy(desc(S.siteOrders.createdAt))
    .limit(50);
}

/** The same customer's international order requests (their id, or their code-verified email for guest requests). */
export async function customerRequests(customerId: number, email: string) {
  const Q = S.siteQuoteRequests;
  return siteDb
    .select({ reference: Q.reference, status: Q.status, items: Q.items, details: Q.details, createdAt: Q.createdAt })
    .from(Q)
    .where(and(eq(Q.kind, "export"), or(eq(Q.customerId, customerId), and(isNull(Q.customerId), sql`lower(${Q.email}) = ${email.trim().toLowerCase()}`))))
    .orderBy(desc(Q.createdAt))
    .limit(50);
}

// ---------- orders ----------

/**
 * Prices the cart from the database: only published products sold online ("Show the price"). A product that changed
 * or is no longer sold online is reported back instead of being ordered at a stale price.
 */
export async function priceCart(items: { slug: string; qty: number }[]): Promise<{ lines: OrderLine[]; problems: string[] }> {
  const slugs = [...new Set(items.map((i) => i.slug))];
  const rows = slugs.length
    ? await siteDb
        .select({ id: S.siteProducts.id, slug: S.siteProducts.slug, name: S.siteProducts.name, mpn: S.siteProducts.mpn, status: S.siteProducts.status, priceMode: S.siteProducts.priceMode, listPrice: S.siteProducts.listPrice, salePrice: S.siteProducts.salePrice, saleStartsAt: S.siteProducts.saleStartsAt, saleEndsAt: S.siteProducts.saleEndsAt })
        .from(S.siteProducts)
        .where(inArray(S.siteProducts.slug, slugs))
    : [];
  const lines: OrderLine[] = [];
  const problems: string[] = [];
  for (const item of items) {
    const p = rows.find((r) => r.slug === item.slug);
    if (!p || p.status !== "published") problems.push(`${item.slug} is no longer available`);
    else if (p.priceMode !== "public" || !p.listPrice) problems.push(`${p.name} is sold on quote only`);
    else {
      const same = lines.find((l) => l.productId === p.id);
      if (same) same.qty = Math.min(100, same.qty + item.qty);
      // a running sale is what the page shows, so it is what the buyer pays
      else lines.push({ productId: p.id, slug: p.slug, name: p.name, mpn: p.mpn, qty: item.qty, unitPrice: effectivePrice(p).price ?? p.listPrice });
    }
  }
  return { lines, problems };
}

/**
 * Places an order (prices from the database), then emails the customer and the store and alerts the sales team. Emails
 * failing never lose an order. Signing in is optional again (owner 2026-12-10: the emailed code cost orders): a guest
 * gives name, mobile and email; a signed-in buyer's order carries their own verified email.
 * Online orders are for the UAE only (owner 2026-12-13): a UAE mobile and delivery or collection in the UAE (the
 * checkout schema), and no card or bank transfer from an IP address outside the UAE (`ipCountry`, "" = not known).
 */
export async function placeOrder(
  form: CheckoutInput,
  customerId: number | null,
  site: string,
  ipCountry = "",
): Promise<{ number: string; total: string; payment: CheckoutInput["payment"]; token?: string; payUrl?: string; payError?: string }> {
  const store = await getStore();
  const customer = customerId ? await getCustomer(customerId) : null;
  const input: CheckoutInput = { ...form, email: customer?.email ?? form.email };
  const offered = paymentsFrom(store.payments, ipCountry, store.uaeOnlyPayments);
  if (!offered.includes(input.payment)) {
    if (store.payments.includes(input.payment)) throw new StoreProblem("Online payment and bank transfer are for shoppers in the UAE. Please choose cash on delivery, or order on WhatsApp.");
    throw new StoreProblem("That way of paying is not offered. Please pick another.");
  }
  if (input.payment === "card" && !nomodConfigured()) throw new StoreProblem("That way of paying is not offered. Please pick another.");
  return saveOrder(store, input, customerId, site);
}

async function saveOrder(store: StoreSettings, input: CheckoutInput, customerId: number | null, site: string): ReturnType<typeof placeOrder> {
  const priced = await priceCart(input.items);
  if (priced.problems.length) throw new StoreProblem(`Please update your cart: ${priced.problems.join("; ")}.`, 409);
  // an offer from a cart reminder (Website › Abandoned carts), read from the cart row, never from the browser
  const offer: { cartId: number; offer: CartOffer } | null = input.offer ? await offerFromToken(input.offer) : null;
  // the delivery charge is worked out here from the store settings, never taken from the browser
  const { lines, fee } = applyCartOffer(priced.lines, deliveryFee(store.delivery, orderTotals(priced.lines).total, input.delivery, input.address.emirate), offer?.offer ?? "");
  const totals = orderTotals([...lines, { qty: 1, unitPrice: fee }]);
  const address: OrderAddress = input.delivery === "delivery" ? { emirate: input.address.emirate, area: input.address.area, street: input.address.street } : { emirate: "", area: "", street: "" };
  const order = await siteDb.transaction(async (tx) => {
    const [row] = await tx
      .insert(S.siteOrders)
      .values({
        number: `tmp-${Date.now()}-${randomInt(0, 1e6)}`,
        customerId,
        name: input.name,
        email: input.email.toLowerCase(),
        phone: input.phone,
        company: input.company,
        trn: input.trn.replace(/\s/g, ""),
        delivery: input.delivery,
        address,
        payment: input.payment,
        items: lines,
        deliveryFee: fee,
        ...totals,
        notes: input.notes,
        location: input.location ? { ...input.location, at: new Date().toISOString() } : null,
        site,
        attribution: input.attribution && Object.keys(input.attribution).length ? input.attribution : null,
        internalNote: offer ? `Cart reminder offer: ${OFFER_LABEL[offer.offer]}` : "",
      })
      .returning({ id: S.siteOrders.id });
    const number = orderNumber(row.id);
    await tx.update(S.siteOrders).set({ number }).where(eq(S.siteOrders.id, row.id));
    return { id: row.id, number };
  });
  const cart = await markCartOrdered(input.cartKey, offer?.cartId ?? null, order.number).catch((e) => console.error("[store] cart not marked ordered:", (e as Error).message));
  void alertOrder({ ...order, name: input.name, phone: input.phone, email: input.email, total: totals.total, items: lines, delivery: input.delivery, address }, cart?.visitor ?? "");
  if (customerId && input.delivery === "delivery" && input.address.emirate) {
    // a new delivery address goes into the address book (the first one becomes the default)
    const c = await getCustomer(customerId);
    if (c) {
      const book = addressBook(c);
      const same = (a: BookAddress) => a.emirate === input.address.emirate && a.area.toLowerCase() === input.address.area.toLowerCase() && a.street.toLowerCase() === input.address.street.toLowerCase();
      if (!book.some(same) && book.length < 10) {
        const next: BookAddress[] = [...book, { id: `a${Date.now().toString(36)}`, label: book.length ? "Delivery" : "Address", emirate: input.address.emirate, area: input.address.area, street: input.address.street, isDefault: !book.length }];
        await updateCustomer(customerId, { name: c.name, phone: c.phone, company: c.company, trn: c.trn, addresses: next });
      }
    }
  }
  if (customerId) {
    // the profile fills in from the first order, so the next checkout is quicker
    await siteDb
      .update(S.siteCustomers)
      .set({ name: sql`coalesce(nullif(${S.siteCustomers.name}, ''), ${input.name})`, phone: sql`coalesce(nullif(${S.siteCustomers.phone}, ''), ${input.phone})` })
      .where(eq(S.siteCustomers.id, customerId));
  }
  if (input.payment === "card") {
    // emails go out once Nomod confirms the payment (markPaid); an unpaid order waits in Website › Orders
    const token = payToken(order.number);
    try {
      const { url } = await openCheckout(order.id);
      return { number: order.number, total: totals.total, payment: "card", token, payUrl: url };
    } catch (e) {
      console.error(`[store] ${order.number}: could not open the online payment:`, (e as Error).message);
      return { number: order.number, total: totals.total, payment: "card", token, payError: "We saved your order but could not open the payment page." };
    }
  }
  const placed: MailOrder = { ...input, address, number: order.number, email: input.email.toLowerCase(), items: lines, deliveryFee: fee, ...totals };
  void orderEmails(store, placed).catch((e) => console.error("[store] order emails failed:", (e as Error).message));
  return { number: order.number, total: totals.total, payment: input.payment };
}

// ---------- online payment (Nomod Hosted Checkout, nomod.ts) ----------

const siteUrl = () => process.env.SITE_PUBLIC_URL || "https://zeronixtech.com";

/** Proves a return or "try again" link was made by us for this order, so order numbers cannot be walked through. */
export function payToken(number: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) throw new Error("AUTH_SECRET is missing or too short");
  return createHmac("sha256", `${secret}:site-pay`).update(number).digest("base64url").slice(0, 24);
}

function tokenOk(number: string, token: string): boolean {
  const a = Buffer.from(payToken(number));
  const b = Buffer.from(String(token ?? ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

async function orderByNumber(number: string, token: string) {
  if (!/^WEB-\d{5,}$/.test(number) || !tokenOk(number, token)) throw new StoreProblem("This payment link is not valid.", 404);
  const [o] = await siteDb.select().from(S.siteOrders).where(eq(S.siteOrders.number, number));
  if (!o || o.payment !== "card") throw new StoreProblem("This payment link is not valid.", 404);
  return o;
}

/**
 * A new Hosted Checkout for the order's full total; the latest one is kept on the order. Checked again here: only an open,
 * unpaid card order delivered in the UAE can be paid online (never an international one, owner 2026-12-13).
 */
async function openCheckout(orderId: number): Promise<{ url: string }> {
  const [o] = await siteDb.select().from(S.siteOrders).where(eq(S.siteOrders.id, orderId));
  if (!o || o.payment !== "card" || o.paidAt || o.status === "cancelled") throw new StoreProblem("This order cannot be paid online.", 409);
  if (o.delivery === "export" || (o.address.country && o.address.country !== "AE")) throw new StoreProblem("Online payment is for delivery in the UAE only.", 409);
  const token = payToken(o.number);
  const body = nomodCheckoutBody(
    { number: o.number, name: o.name, email: o.email, phone: o.phone, company: o.company, items: o.items, deliveryFee: o.deliveryFee, total: o.total },
    { success: returnUrl(siteUrl(), o.number, token, "success"), failure: returnUrl(siteUrl(), o.number, token, "failure"), cancelled: returnUrl(siteUrl(), o.number, token, "cancelled") },
    o.site,
  );
  const checkout = await createCheckout(body, siteUrl());
  await siteDb.update(S.siteOrders).set({ paymentRef: checkout.id, updatedAt: new Date() }).where(eq(S.siteOrders.id, o.id));
  return { url: checkout.url };
}

export type PayState = "paid" | "pending" | "failed" | "closed";

/**
 * Asks Nomod about the order's latest checkout and records a payment. The return page and the worker both call it;
 * the redirect alone never marks an order paid. "closed" = cancelled by us, nothing more to pay.
 */
async function refreshPayment(o: typeof S.siteOrders.$inferSelect): Promise<PayState> {
  if (o.paidAt) return "paid";
  if (o.status === "cancelled" && (!o.paymentRef || o.syncNote)) return "closed";
  if (!o.paymentRef) return "failed";
  const c = await getCheckout(o.paymentRef);
  // paid through an old link after we cancelled it: never marked paid, the team refunds or reopens it
  if (o.status === "cancelled") {
    if (c.status === "paid") {
      console.error(`[store] ${o.number}: Nomod reports a payment on a cancelled order. Not marked paid.`);
      await siteDb.update(S.siteOrders).set({ syncNote: `Nomod reports AED ${c.amount} paid on this cancelled order. Check the payment in Nomod and refund or reopen it.`, updatedAt: new Date() }).where(eq(S.siteOrders.id, o.id));
    }
    return "closed";
  }
  if (c.status === "paid") {
    if (Number.isFinite(c.amount) && Math.abs(c.amount - Number(o.total)) > 0.01) {
      console.error(`[store] ${o.number}: Nomod says paid AED ${c.amount}, the order is AED ${o.total}. Not marked paid.`);
      const note = `Nomod reports AED ${c.amount} paid against a total of AED ${o.total}. Check the payment in Nomod.`;
      if (o.syncNote !== note) await siteDb.update(S.siteOrders).set({ syncNote: note, updatedAt: new Date() }).where(eq(S.siteOrders.id, o.id));
      return "pending";
    }
    await markPaid(o.id);
    return "paid";
  }
  return c.status === "created" ? "pending" : "failed";
}

/** Records the payment once (two callers at the same moment send one email), moves the order to Paid, sends the emails. */
async function markPaid(id: number) {
  const [o] = await siteDb
    .update(S.siteOrders)
    .set({ paidAt: new Date(), status: sql`case when ${S.siteOrders.status} in ('new', 'confirmed') then 'paid' else ${S.siteOrders.status} end`, updatedAt: new Date() })
    .where(and(eq(S.siteOrders.id, id), isNull(S.siteOrders.paidAt)))
    .returning();
  if (!o) return;
  void closeOrderAlert(id, ["web_payment"]);
  const store = await getStore();
  void orderEmails(store, mailOrder(o)).catch((e) => console.error("[store] order emails failed:", (e as Error).message));
}

/** The return page: where the payment stands now. */
export async function paymentStatus(number: string, token: string): Promise<{ number: string; total: string; state: PayState }> {
  const o = await orderByNumber(number, token);
  const state = await refreshPayment(o).catch((e) => {
    if (e instanceof NomodError) return "pending" as const; // Nomod unreachable: ask again later rather than say it failed
    throw e;
  });
  return { number: o.number, total: o.total, state };
}

/** "Try again": a fresh checkout for an order that is not paid yet. */
export async function retryPayment(number: string, token: string): Promise<{ state: PayState; payUrl?: string }> {
  const o = await orderByNumber(number, token);
  const state = await refreshPayment(o).catch(() => "failed" as const);
  if (state === "paid" || state === "closed") return { state };
  try {
    return { state: "pending", payUrl: (await openCheckout(o.id)).url };
  } catch (e) {
    if (e instanceof StoreProblem) throw e;
    console.error(`[store] ${o.number}: could not open the online payment:`, (e as Error).message);
    throw new StoreProblem("The payment page could not be opened. Please try again in a moment, or call us.", 502);
  }
}

/** The worker, every 5 minutes: card orders of the last 3 days whose customer paid but never came back to the site. */
export async function syncOnlinePayments(): Promise<string[]> {
  if (!nomodConfigured()) return [];
  const open = await siteDb
    .select()
    .from(S.siteOrders)
    .where(and(eq(S.siteOrders.payment, "card"), isNull(S.siteOrders.paidAt), ne(S.siteOrders.paymentRef, ""), or(ne(S.siteOrders.status, "cancelled"), eq(S.siteOrders.syncNote, "")), gt(S.siteOrders.createdAt, new Date(Date.now() - 3 * 86400_000))))
    .limit(50);
  const paid: string[] = [];
  for (const o of open) {
    const state = await refreshPayment(o).catch((e: Error) => {
      console.error(`[store] ${o.number}: payment check failed:`, e.message);
      return "pending" as const;
    });
    if (state === "paid") paid.push(o.number);
  }
  // still unpaid an hour on (also card orders whose payment page never opened): one bell line to call the customer
  const stale = await siteDb
    .select()
    .from(S.siteOrders)
    .where(and(eq(S.siteOrders.payment, "card"), isNull(S.siteOrders.paidAt), ne(S.siteOrders.status, "cancelled"), lt(S.siteOrders.createdAt, new Date(Date.now() - UNPAID_AFTER)), gt(S.siteOrders.createdAt, new Date(Date.now() - 3 * 86400_000))))
    .limit(50);
  for (const o of stale) if (!paid.includes(o.number)) await alertUnpaid(o);
  return paid;
}


/** A site_orders row in the shape the email templates take. */
const mailOrder = (o: typeof S.siteOrders.$inferSelect): MailOrder => ({ ...o });

/** The customer's confirmation and the team's notice (branded HTML + plain text, store-email-core.ts). */
async function orderEmails(store: StoreSettings, o: MailOrder) {
  if (!store.mailUserId) return;
  await sendStoreMail(store, { to: o.email, ...orderPlacedEmail(o, store, siteUrl()) });
  if (store.notifyEmail) await sendStoreMail(store, { to: store.notifyEmail, ...staffOrderEmail(o, siteUrl()) });
}

/**
 * A new international order request: the customer's acknowledgement, the team's email and the bell alert. Sent after the
 * request is stored, never throws: a mail problem must not lose the request or make the customer send it twice.
 */
export async function orderRequestNotices(r: MailRequest & { id: number }): Promise<void> {
  const store = await getStore().catch(() => STORE_DEFAULTS);
  await alertRequest({ id: r.id, reference: r.reference, name: r.name, company: r.company, country: r.details.country, subtotal: r.details.subtotal, items: r.items }, store.exportOwnerId);
  if (!store.mailUserId) return;
  const portal = (process.env.PORTAL_URL || "https://zeronixos.online").replace(/\/+$/, "");
  await sendStoreMail(store, { to: r.email, ...requestReceivedEmail(r, siteUrl()) }).catch((e) => console.error("[store] request email failed:", (e as Error).message));
  if (store.notifyEmail) await sendStoreMail(store, { to: store.notifyEmail, ...staffRequestEmail(r, siteUrl(), portal) }).catch((e) => console.error("[store] request staff email failed:", (e as Error).message));
}

/**
 * Tells the customer their order moved on (confirmed, paid, shipped / ready to collect, delivered, cancelled). Called
 * when the team changes the status in Website › Orders and when the Sales sync marks it paid or delivered. Never
 * throws: a mail problem must not undo the status change.
 */
export async function sendStatusEmail(id: number, status: string) {
  if (!MAIL_STATUSES.includes(status)) return;
  try {
    const store = await getStore();
    if (!store.mailUserId) return;
    const [o] = await siteDb.select().from(S.siteOrders).where(eq(S.siteOrders.id, id));
    if (!o || !o.email) return;
    await sendStoreMail(store, { to: o.email, ...orderStatusEmail(mailOrder(o), status as MailStatus, store, siteUrl()) });
  } catch (e) {
    console.error(`[store] status email for order ${id} failed:`, (e as Error).message);
  }
}

// ---------- Website › Orders ----------

export async function orderCounts(): Promise<Record<string, number>> {
  const rows = await siteDb.select({ status: S.siteOrders.status, n: sql<number>`count(*)::int` }).from(S.siteOrders).groupBy(S.siteOrders.status);
  return Object.fromEntries(rows.map((r) => [r.status, r.n]));
}

export const listOrders = (status: OrderStatus, page = 1, pageSize = 50) =>
  siteDb
    .select()
    .from(S.siteOrders)
    .where(eq(S.siteOrders.status, status))
    .orderBy(desc(S.siteOrders.createdAt), desc(S.siteOrders.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

export async function setOrderStatus(id: number, status: OrderStatus, internalNote?: string, tracking?: { courier: string; number: string }) {
  const [before] = await siteDb.select({ status: S.siteOrders.status }).from(S.siteOrders).where(eq(S.siteOrders.id, id));
  await siteDb
    .update(S.siteOrders)
    // the tracking is saved before the "on its way" email, which shows it
    .set({ status, ...(internalNote === undefined ? {} : { internalNote }), ...(tracking ? { tracking } : {}), updatedAt: new Date() })
    .where(eq(S.siteOrders.id, id));
  // the customer hears about a real change only (saving a note on the same status sends nothing)
  if (before && before.status !== status) {
    if (status === "delivered") await orderDelivered(id);
    void sendStatusEmail(id, status);
    await closeOrderAlert(id);
  }
}

