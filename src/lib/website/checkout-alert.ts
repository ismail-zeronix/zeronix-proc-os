import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { allowedApps } from "@/lib/apps";
import { countryName } from "@/lib/countries";
import { notify, resolveFor, type NotifyInput } from "@/lib/notifications";
import { agentIds, notifyAgents, savePartial } from "@/lib/webchat/chats";
import { allow } from "@/lib/webchat/public";
import { alertWorthy, itemsLine } from "./carts-core";
import { aedText } from "./store-email-core";

/**
 * Tells the sales team about a shopper while they are still there (owner 2026-12-08): once someone at the checkout can be
 * reached, everyone who answers website chats gets a bell line with a toast and sound (who, phone, email, what is in the
 * cart), and their website chat gets the same contact details. One alert a cart; it closes when they order, or when the
 * cart is dismissed or sent a reminder. A new order alerts the same people. Nothing here may stop a cart or an order.
 */

type Cart = { id: number; email: string; name: string; phone: string; stage: string; itemCount: number; items: { name: string; qty: number }[]; total: string; chatVisitor: string; country: string };

/** At most this many new checkout alerts an hour from one IP address, so a bot cannot flood the bell. */
const PER_IP = 5;

/** The newest website chat of a browser (the chat widget's own browser id). */
async function chatOf(visitor: string) {
  if (!visitor) return null;
  const [chat] = await db.select().from(schema.webChats).where(eq(schema.webChats.visitorKey, visitor)).orderBy(desc(schema.webChats.createdAt)).limit(1);
  return chat ?? null;
}

/** Sends the alert; people without the Website app get a link that they can open. */
async function tell(input: Omit<NotifyInput, "userIds" | "kind" | "link">, websiteLink: string, otherLink: string) {
  const ids = new Set(await agentIds());
  const users = await db.select({ id: schema.users.id, role: schema.users.role, apps: schema.users.apps }).from(schema.users).where(eq(schema.users.isActive, true));
  const agents = users.filter((u) => ids.has(u.id));
  const website = agents.filter((u) => allowedApps(u).includes("website")).map((u) => u.id);
  await notify({ ...input, kind: "system", userIds: website, link: websiteLink });
  await notify({ ...input, kind: "system", userIds: agents.filter((u) => !website.includes(u.id)).map((u) => u.id), link: otherLink });
}

export async function alertCheckout(cart: Cart, opts: { asked: boolean; ip: string }): Promise<void> {
  try {
    const chat = await chatOf(cart.chatVisitor);
    if (chat) {
      if (cart.email || cart.phone) await savePartial(chat, { name: cart.name, email: cart.email, phone: cart.phone, company: "" });
      // the cart card in an open conversation reads the cart again
      await notifyAgents(chat.id);
    }
    if (!alertWorthy(cart, opts.asked)) return;
    const key = `web-checkout-${cart.id}`;
    const n = schema.notifications;
    const [open] = await db.select({ id: n.id }).from(n).where(and(eq(n.rule, "web_checkout"), eq(n.dedupeKey, key), isNull(n.resolvedAt))).limit(1);
    if (open || !allow(`checkout-alert:${opts.ip}`, PER_IP, 60 * 60_000)) return;
    const link = chat ? `/chat/website?c=${chat.id}` : "";
    await tell(
      {
        rule: "web_checkout",
        priority: "high",
        title: `At the checkout now: ${cart.name || cart.email} · ${aedText(cart.total)}`,
        body: [cart.phone, cart.name && cart.email, itemsLine(cart.items), cart.country].filter(Boolean).join(" · "),
        record: { type: "site_cart", id: cart.id },
        key,
      },
      link || "/website/carts?tab=active",
      link,
    );
  } catch (e) {
    console.error("[store] checkout alert failed:", (e as Error).message);
  }
}

/** The cart was ordered, dismissed or sent a reminder: its alert is done. */
export async function closeCheckoutAlert(cartId: number): Promise<void> {
  await resolveFor(await agentIds(), "web_checkout", { type: "site_cart", id: cartId }).catch((e) => console.error("[store] checkout alert not closed:", (e as Error).message));
}

export async function alertOrder(o: { id: number; number: string; name: string; phone: string; email: string; total: string; items: { name: string; qty: number }[]; delivery: string; address: { country?: string } }, visitor: string): Promise<void> {
  try {
    const chat = await chatOf(visitor);
    if (chat) await notifyAgents(chat.id);
    const where = o.delivery === "export" ? `Export to ${countryName(o.address.country ?? "")}, VAT 0%` : "";
    await tell(
      {
        rule: "web_order",
        priority: "high",
        title: `New web order ${o.number}: ${o.name} · ${aedText(o.total)}`,
        body: [where, o.phone, o.email, itemsLine(o.items)].filter(Boolean).join(" · "),
        record: { type: "site_order", id: o.id },
        key: `web-order-${o.id}`,
      },
      "/website/orders",
      chat ? `/chat/website?c=${chat.id}` : "",
    );
  } catch (e) {
    console.error("[store] order alert failed:", (e as Error).message);
  }
}

/** Someone has picked the order up (its status moved on). */
export async function closeOrderAlert(orderId: number, rules = ["web_order", "web_payment"]): Promise<void> {
  const ids = await agentIds();
  for (const rule of rules)
    await resolveFor(ids, rule, { type: "site_order", id: orderId }).catch((e) => console.error("[store] order alert not closed:", (e as Error).message));
}

/**
 * A card order not paid an hour after it was placed (owner 2026-12-13): one bell line to call the customer. Sent once per
 * order, even after someone closes it, so the 5-minute payment check never repeats it.
 */
export async function alertUnpaid(o: { id: number; number: string; name: string; phone: string; total: string }): Promise<void> {
  try {
    const key = `web-pay-${o.id}`;
    const n = schema.notifications;
    const [sent] = await db.select({ id: n.id }).from(n).where(eq(n.dedupeKey, key)).limit(1);
    if (sent) return;
    await tell(
      {
        rule: "web_payment",
        priority: "high",
        title: `Payment not completed: ${o.number} · ${o.name} · ${aedText(o.total)}`,
        body: `Card payment not finished after an hour. Call the customer: ${o.phone}`,
        record: { type: "site_order", id: o.id },
        key,
      },
      "/website/orders",
      "",
    );
  } catch (e) {
    console.error("[store] unpaid alert failed:", (e as Error).message);
  }
}

const REQUEST_LINK = "/website/leads?kind=export";

/**
 * A new international order request (owner 2026-12-13): one high bell line for the website chat agents and the optional
 * "Export requests also go to" person (Website › Settings › Store). It closes when the request is converted or spam.
 */
export async function alertRequest(r: { id: number; reference: string; name: string; company: string; country: string; subtotal: string; items: { name: string; qty: number }[] }, exportOwnerId: number | null): Promise<void> {
  try {
    const input = {
      rule: "web_request",
      priority: "high" as const,
      title: `International order request ${r.reference}: ${r.company || r.name} · ${countryName(r.country)}`,
      body: [`Estimated ${aedText(r.subtotal)}`, itemsLine(r.items)].join(" · "),
      record: { type: "site_quote", id: r.id },
      key: `web-request-${r.id}`,
    };
    await tell(input, REQUEST_LINK, "");
    if (exportOwnerId && !(await agentIds()).includes(exportOwnerId)) await notify({ ...input, kind: "system", userIds: [exportOwnerId], link: REQUEST_LINK });
  } catch (e) {
    console.error("[store] request alert failed:", (e as Error).message);
  }
}

/** The request was converted to a deal or marked spam: its alert is done. */
export async function closeRequestAlert(id: number, exportOwnerId: number | null): Promise<void> {
  const ids = [...new Set([...(await agentIds()), ...(exportOwnerId ? [exportOwnerId] : [])])];
  await resolveFor(ids, "web_request", { type: "site_quote", id }).catch((e) => console.error("[store] request alert not closed:", (e as Error).message));
}
