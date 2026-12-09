import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, isNotNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { allowedApps } from "@/lib/apps";
import { publish, publishToVisitor } from "@/lib/chat/bus";
import { presenceMap } from "@/lib/chat/presence";
import { isFreeMail } from "@/lib/prospecting/constants";
import { locateIp, placeAt } from "./geo";
import { contactsFromDraft, contactsIn, isDomain, networkKind, visitorHeat } from "./qualify";
import {
  FEEDBACK_TAGS,
  webPreview,
  type VisitorState,
  type WebBlock,
  type WebFacets,
  type WebListFilter,
  type WebChatSummary,
  type WebClientInfo,
  type WebMessage,
  type WebPartialLead,
  type WebSiteEvent,
  type WebVisitorInfo,
} from "./types";
import { UserError } from "@/lib/user-error";
import { getSetting } from "@/lib/settings";
import { getBrandRow } from "@/lib/brand";
import type { WebAgentCard } from "./replies";

/**
 * The website chat (the widget on www.zeronix.ae). A visitor's chat is created the moment they land, so the sales team
 * hears them arrive; they must send the lead form before they can write, unless an agent turns the form off for their
 * chat (setFormOff) and asks for the details later, once the visitor is ready. Events reach the portal through the same live
 * stream as the team chat (lib/chat/bus.ts), and the visitor's widget through its own stream (/api/widget/stream).
 */

type Chat = typeof schema.webChats.$inferSelect;

/** A visitor counts as on the site while their widget has checked in within this long (it pings every 20 s). */
const ONLINE_MS = 60_000;

export const isOnline = (c: Pick<Chat, "visitorSeenAt">) => Date.now() - c.visitorSeenAt.getTime() < ONLINE_MS;

/** People who answer website chats: active users with the CRM app. */
export async function agentIds(): Promise<number[]> {
  const rows = await db
    .select({ id: schema.users.id, role: schema.users.role, apps: schema.users.apps })
    .from(schema.users)
    .where(eq(schema.users.isActive, true));
  return rows.filter((u) => allowedApps(u).includes("crm")).map((u) => u.id);
}

/** Tells every agent's portal to re-read the Website list. */
export async function notifyAgents(chatId: number) {
  await publish(await agentIds(), { t: "web.update", chatId });
}

/** Sales people the visitor sees as "online now": agents with the portal open, not on do not disturb. First name only. */
export async function onlineTeam(): Promise<VisitorState["team"]> {
  const presence = await presenceMap();
  const ids = (await agentIds()).filter((id) => presence[id] === "online" || presence[id] === "away");
  if (!ids.length) return [];
  const rows = await db
    .select({ name: schema.users.name, title: schema.users.jobTitle })
    .from(schema.users)
    .where(inArray(schema.users.id, ids))
    .orderBy(asc(schema.users.name));
  return rows.map((r) => ({ name: firstName(r.name), title: r.title || "Sales" }));
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

function toMessage(row: typeof schema.webChatMessages.$inferSelect, agentName: string | null): WebMessage {
  return {
    id: row.id,
    chatId: row.chatId,
    sender: row.sender,
    name: row.sender === "agent" ? agentName : null,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function chatByToken(token: string): Promise<Chat | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [row] = await db.select().from(schema.webChats).where(eq(schema.webChats.token, token));
  return row ?? null;
}

export async function chatById(id: number): Promise<Chat | null> {
  const [row] = await db.select().from(schema.webChats).where(eq(schema.webChats.id, id));
  return row ?? null;
}

async function agentOf(c: Chat): Promise<{ id: number; name: string; title: string } | null> {
  if (!c.agentId) return null;
  const [u] = await db.select({ id: schema.users.id, name: schema.users.name, title: schema.users.jobTitle }).from(schema.users).where(eq(schema.users.id, c.agentId));
  return u ?? null;
}

/** Every line of a chat, oldest first. Agent lines carry the agent's first name for the visitor. */
export async function messagesOf(chatId: number, full = false): Promise<WebMessage[]> {
  const rows = await db
    .select({ m: schema.webChatMessages, agent: schema.users.name })
    .from(schema.webChatMessages)
    .leftJoin(schema.users, eq(schema.users.id, schema.webChatMessages.userId))
    .where(eq(schema.webChatMessages.chatId, chatId))
    .orderBy(asc(schema.webChatMessages.id));
  return rows.map((r) => toMessage(r.m, r.agent ? (full ? r.agent : firstName(r.agent)) : null));
}

export async function visitorState(c: Chat): Promise<VisitorState> {
  const agent = await agentOf(c);
  return {
    status: c.status,
    leadDone: !!c.leadAt,
    agent: agent && { name: firstName(agent.name), title: agent.title || "Sales" },
    messages: await messagesOf(c.id),
    team: await onlineTeam(),
    rated: c.rating != null,
    ...formState(c),
    formStyle: (await getSetting("webchat_form_style")) === "form" ? "form" : "steps",
  };
}

/** The lead form switch as the visitor's widget sees it. */
function formState(c: Pick<Chat, "formOff" | "detailsAskedAt" | "leadAt">): { formOff: boolean; askDetails: string | null } {
  return { formOff: c.formOff, askDetails: c.formOff && !c.leadAt ? (c.detailsAskedAt?.toISOString() ?? null) : null };
}

/** What "Share my contact" fills in: the agent's own name, title, email and phone, and the company's. */
export async function agentCard(userId: number): Promise<WebAgentCard> {
  const [u] = await db
    .select({ name: schema.users.name, title: schema.users.jobTitle, email: schema.users.email, phone: schema.users.phone })
    .from(schema.users)
    .where(eq(schema.users.id, userId));
  const brand = await getBrandRow();
  return {
    name: u?.name ?? "",
    title: u?.title ?? "",
    email: u?.email ?? "",
    phone: u?.phone ?? "",
    company: brand?.company || "Zeronix",
    companyPhone: (brand?.mainPhone ?? "").split(/[|,]/)[0]?.trim() ?? "",
    website: brand?.website ?? "",
  };
}

/** The visitor panel beside a chat in the portal. */
export async function visitorInfo(c: Chat): Promise<WebVisitorInfo> {
  // earlier chats from the same browser (returning visitor)
  const previous = c.visitorKey
    ? await db
        .select({ id: schema.webChats.id, createdAt: schema.webChats.createdAt, status: schema.webChats.status, rating: schema.webChats.rating })
        .from(schema.webChats)
        .where(and(eq(schema.webChats.visitorKey, c.visitorKey), ne(schema.webChats.id, c.id), lt(schema.webChats.createdAt, c.createdAt)))
        .orderBy(desc(schema.webChats.createdAt))
        .limit(10)
    : [];
  // the same browser sent its details in an earlier chat
  const [known] =
    !c.leadAt && c.visitorKey
      ? await db
          .select({ id: schema.webChats.id, name: schema.webChats.name, email: schema.webChats.email, phone: schema.webChats.phone, company: schema.webChats.company, leadAt: schema.webChats.leadAt })
          .from(schema.webChats)
          .where(and(eq(schema.webChats.visitorKey, c.visitorKey), ne(schema.webChats.id, c.id), isNotNull(schema.webChats.leadAt)))
          .orderBy(desc(schema.webChats.leadAt))
          .limit(1)
      : [];
  const network = networkKind(c.geo?.ip?.org, c.geo?.ip?.isp);
  return {
    userAgent: c.userAgent,
    ip: c.ip,
    referrer: c.referrer,
    pages: c.pages,
    client: c.client,
    geo: c.geo,
    previous: previous.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() })),
    createdAt: c.createdAt.toISOString(),
    acceptedAt: c.acceptedAt?.toISOString() ?? null,
    closedAt: c.closedAt?.toISOString() ?? null,
    closedBy: c.closedBy,
    rating: c.rating,
    feedbackTags: c.feedbackTags,
    feedback: c.feedback,
    dealId: c.dealId,
    site: c.site,
    context: c.context,
    draft: c.draft,
    draftAt: c.draftAt?.toISOString() ?? null,
    events: c.events,
    network,
    known: known ? { chatId: known.id, name: known.name, email: known.email, phone: known.phone, company: known.company, at: known.leadAt!.toISOString() } : null,
    record: await visitorRecord(c),
    cart: await cartOf(c.visitorKey),
    crm: await crmMatch([c.email, known?.email ?? ""], network === "business" ? (c.geo?.ip?.domain ?? "") : ""),
  };
}

/** Their cart in the shop, read by the Website code (only it may open the website database); never in the way of the chat. */
async function cartOf(visitorKey: string | null): Promise<WebVisitorInfo["cart"]> {
  if (!visitorKey || !process.env.SITE_DATABASE_URL) return null;
  // loaded when needed: the cart code imports this file for its alerts
  return import("@/lib/website/carts").then((m) => m.cartOfVisitor(visitorKey)).catch(() => null);
}

/** Bare host of a website or domain: "https://www.acme.ae/about" → "acme.ae". */
function domainOf(v: string): string {
  return (
    v
      .trim()
      .toLowerCase()
      .replace(/^[a-z]+:\/\//, "")
      .replace(/^www\./, "")
      .split(/[/?#:]/)[0] ?? ""
  );
}

/**
 * A CRM company the visitor belongs to: a contact with their email, else a contact or company website on their email's
 * domain (not gmail and the like), else the domain of the company network they browse from.
 */
async function crmMatch(emails: string[], networkDomain: string): Promise<WebVisitorInfo["crm"]> {
  const list = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@")))];
  const co = schema.companies;
  const ct = schema.contacts;
  type Hit = Omit<NonNullable<WebVisitorInfo["crm"]>, "deals" | "orders">;
  let hit: Hit | null = null;
  if (list.length) {
    const [row] = await db
      .select({ companyId: co.id, companyName: co.name, contactName: ct.name })
      .from(ct)
      .innerJoin(co, eq(co.id, ct.companyId))
      .where(inArray(sql`lower(${ct.email})`, list))
      .limit(1);
    if (row) hit = { ...row, how: "email" };
  }
  const tries: [string, Hit["how"]][] = [
    ...list.map((e): [string, Hit["how"]] => [domainOf(e.split("@")[1] ?? ""), "email domain"]).filter(([d]) => !isFreeMail(d)),
    ...(networkDomain ? [[domainOf(networkDomain), "network"] as [string, Hit["how"]]] : []),
  ];
  for (const [domain, how] of tries) {
    if (hit) break;
    // an email still being typed may hold anything ("a@%.com"); only real domains go into the searches below
    if (!isDomain(domain)) continue;
    const [byContact] = await db
      .select({ companyId: co.id, companyName: co.name })
      .from(ct)
      .innerJoin(co, eq(co.id, ct.companyId))
      .where(sql`lower(${ct.email}) LIKE ${`%@${domain}`}`)
      .limit(1);
    const [found] = byContact
      ? [byContact]
      : await db
          .select({ companyId: co.id, companyName: co.name })
          .from(co)
          .where(sql`lower(${co.website}) ~ ${`(^|[/.@])${domain.replace(/\./g, "\\.")}($|[/:?#])`}`)
          .limit(1);
    if (found) hit = { ...found, contactName: null, how };
  }
  if (!hit) return null;
  const [deals] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.deals).where(eq(schema.deals.companyId, hit.companyId));
  const [orders] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.salesOrders).where(eq(schema.salesOrders.companyId, hit.companyId));
  return { ...hit, deals: deals?.n ?? 0, orders: orders?.n ?? 0 };
}

/** Before the lead form: whatever contact details they typed (null when none). */
function partialOf(c: Chat): WebPartialLead | null {
  if (c.leadAt || !(c.name || c.email || c.phone || c.company)) return null;
  return { name: c.name, email: c.email, phone: c.phone, company: c.company };
}

/** A visitor without the lead form who still left something to follow up on (an email or a phone number). */
const hasPartialContact = sql`(${schema.webChats.email} <> '' OR ${schema.webChats.phone} <> '')`;

/** Chats worth keeping after the visitor leaves: the form, an email or phone, or an agent let them chat without the form. */
const worthKeeping = sql`(${schema.webChats.leadAt} IS NOT NULL OR ${hasPartialContact} OR ${schema.webChats.formOff})`;

function heatOf(c: Chat) {
  return visitorHeat({
    lead: !!c.leadAt,
    partial: !c.leadAt && !!(c.email || c.phone),
    client: c.client,
    pages: c.pages,
    asked: !!c.context && Object.keys(c.context).length > 0,
    network: networkKind(c.geo?.ip?.org, c.geo?.ip?.isp),
    countryCode: c.geo?.ip?.countryCode,
    events: c.events,
  });
}

/** Adds a page to the visitor's trail (a reload of the same page counts once). Keeps the last 300. */
function withPage(pages: Chat["pages"], url: string, title: string): Chat["pages"] {
  if (!url || pages.at(-1)?.url === url) return pages;
  return [...pages, { url, title, at: new Date().toISOString() }].slice(-300);
}

/** "🇦🇪 Dubai": the exact area if they shared it, otherwise the city from their IP. */
function placeOf(c: Chat): string | null {
  const ip = c.geo?.ip;
  const city = c.geo?.precise?.area ?? c.geo?.precise?.city ?? ip?.city ?? ip?.region ?? ip?.country;
  if (!city) return null;
  return `${ip?.flag ? `${ip.flag} ` : ""}${city}`;
}

/** Looks up where the visitor is from their IP (in the background, once per chat and IP); the panel updates when found. */
function locate(chatId: number, ip: string, geo: Chat["geo"]) {
  if (!ip || geo?.ip) return;
  void locateIp(ip)
    .then(async (found) => {
      if (!found) return;
      await db
        .update(schema.webChats)
        .set({ geo: sql`COALESCE(${schema.webChats.geo}, '{}'::jsonb) || jsonb_build_object('ip', ${JSON.stringify(found)}::jsonb)` })
        .where(eq(schema.webChats.id, chatId));
      await notifyAgents(chatId);
    })
    .catch(() => {});
}

/** The visitor left a page: how long they stayed on it and how far down they scrolled. */
export async function pageLeft(c: Chat, url: string, seconds: number, scroll: number): Promise<void> {
  const pages = [...c.pages];
  for (let i = pages.length - 1; i >= 0; i--) {
    if (pages[i].url !== url) continue;
    pages[i] = { ...pages[i], seconds: Math.round((pages[i].seconds ?? 0) + seconds), scroll: Math.max(pages[i].scroll ?? 0, scroll) };
    await db.update(schema.webChats).set({ pages }).where(eq(schema.webChats.id, c.id));
    return;
  }
}

/** The visitor allowed their location: the exact place (street / area) next to the IP-based city. */
export async function savePreciseLocation(c: Chat, lat: number, lon: number, accuracyM: number): Promise<void> {
  const place = await placeAt(lat, lon);
  const precise = { lat, lon, accuracyM: Math.round(accuracyM), address: place?.address ?? `${lat.toFixed(5)}, ${lon.toFixed(5)}`, area: place?.area, city: place?.city, at: new Date().toISOString() };
  await db
    .update(schema.webChats)
    .set({ geo: sql`COALESCE(${schema.webChats.geo}, '{}'::jsonb) || jsonb_build_object('precise', ${JSON.stringify(precise)}::jsonb)` })
    .where(eq(schema.webChats.id, c.id));
  await notifyAgents(c.id);
}

interface Arrival {
  token?: string;
  pageUrl: string;
  pageTitle: string;
  referrer: string;
  userAgent: string;
  ip: string;
  /** The browser's own id for this visitor, and what it tells about itself. */
  visitorKey: string;
  client: WebClientInfo | null;
  /** The website it came from, by the page's origin ("zeronixtech.com"); "" when unknown. */
  site: string;
}

/**
 * The widget loaded on a page. Picks up the visitor's open chat (they moved to another page) or starts a new one. A new
 * chat from a browser that sent the lead form before keeps those details, so the visitor need not type them again.
 */
export async function arrive(a: Arrival): Promise<Chat> {
  const known = a.token ? await chatByToken(a.token) : null;
  const page = { pageUrl: a.pageUrl.slice(0, 1000), pageTitle: a.pageTitle.slice(0, 300) };
  if (known && known.status !== "closed") {
    const wasOnline = isOnline(known);
    const [row] = await db
      .update(schema.webChats)
      .set({
        ...page,
        pages: withPage(known.pages, page.pageUrl, page.pageTitle),
        visitorSeenAt: new Date(),
        ip: a.ip || known.ip,
        visitorKey: known.visitorKey ?? (a.visitorKey || null),
        client: a.client ? { ...known.client, ...a.client } : known.client,
      })
      .where(eq(schema.webChats.id, known.id))
      .returning();
    locate(row.id, row.ip, row.geo);
    // the list shows the page they are on; a visitor coming back makes the portals ring again
    if (!wasOnline || known.pageUrl !== page.pageUrl) await notifyAgents(known.id);
    return row;
  }
  // tidy up: visitors who left a week ago with no way to reach them are of no use
  await db.delete(schema.webChats).where(and(sql`NOT ${worthKeeping}`, lt(schema.webChats.visitorSeenAt, new Date(Date.now() - 7 * 86400_000))));
  const lead = known?.leadAt ? { name: known.name, email: known.email, phone: known.phone, company: known.company, leadAt: new Date() } : {};
  const [row] = await db
    .insert(schema.webChats)
    .values({
      token: randomBytes(24).toString("base64url"),
      ...page,
      pages: withPage([], page.pageUrl, page.pageTitle),
      ...lead,
      referrer: a.referrer.slice(0, 1000),
      userAgent: a.userAgent.slice(0, 400),
      ip: a.ip,
      visitorKey: a.visitorKey || null,
      client: a.client,
      site: a.site,
    })
    .returning();
  await notifyAgents(row.id);
  locate(row.id, row.ip, null);
  return row;
}

/** The widget is still open (its stream pings every 20 s). */
export async function touch(chatId: number): Promise<void> {
  await db.update(schema.webChats).set({ visitorSeenAt: new Date() }).where(eq(schema.webChats.id, chatId));
}

/** The visitor's widget closed and did not come back: the portals stop ringing for them. */
export async function visitorLeft(chatId: number): Promise<void> {
  await db
    .update(schema.webChats)
    .set({ visitorSeenAt: new Date(Date.now() - ONLINE_MS) })
    .where(eq(schema.webChats.id, chatId));
  await notifyAgents(chatId);
}

async function addLine(chatId: number, sender: WebMessage["sender"], body: string, userId: number | null = null): Promise<WebMessage> {
  const [row] = await db.insert(schema.webChatMessages).values({ chatId, sender, userId, body }).returning();
  await db.update(schema.webChats).set({ lastMessageAt: row.createdAt }).where(eq(schema.webChats.id, chatId));
  let name: string | null = null;
  if (userId) {
    const [u] = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, userId));
    name = u?.name ?? null;
  }
  const full = toMessage(row, name);
  await publish(await agentIds(), { t: "web.message", message: full });
  await publishToVisitor(chatId, { t: "message", message: { ...full, name: name && firstName(name) } });
  return full;
}

export interface LeadInput {
  name: string;
  email: string;
  phone: string;
  company: string;
  message: string;
}

/** The visitor sent the lead form; their first question becomes the first line of the chat. */
export async function saveLead(c: Chat, lead: LeadInput): Promise<void> {
  if (c.status === "closed") throw new UserError("This chat has ended.");
  await db
    .update(schema.webChats)
    .set({ name: lead.name, email: lead.email, phone: lead.phone, company: lead.company, leadAt: new Date(), visitorSeenAt: new Date(), draft: "", draftAt: null })
    .where(eq(schema.webChats.id, c.id));
  // mid-conversation (the form was off), so both sides see the moment they shared them
  if (c.formOff) await addLine(c.id, "system", "Contact details shared");
  if (lead.message) await addLine(c.id, "visitor", lead.message);
  if (c.formOff) await publishToVisitor(c.id, { t: "form", ...formState({ ...c, leadAt: new Date() }) });
  await notifyAgents(c.id);
}

export async function visitorSays(c: Chat, body: string): Promise<WebMessage> {
  if (c.status === "closed") throw new UserError("This chat has ended.");
  if (!c.leadAt && !c.formOff) throw new UserError("Please fill in your details first.");
  // "call me on 050 123 4567": a phone number (or, chatting without the form, an email) written in the chat fills in
  // the one still empty
  const found = contactsIn(body);
  const fill = { ...(!c.phone && found.phone ? { phone: found.phone } : {}), ...(!c.leadAt && !c.email && found.email ? { email: found.email } : {}) };
  await db
    .update(schema.webChats)
    .set({ visitorSeenAt: new Date(), draft: "", draftAt: null, ...fill })
    .where(eq(schema.webChats.id, c.id));
  if (Object.keys(fill).length) await notifyAgents(c.id);
  return addLine(c.id, "visitor", body);
}

/**
 * The agent turns the lead form off (the visitor chats freely, and can share their details later from a card the agent
 * offers) or back on. Only before the form is sent, by the agent on the chat or anyone while it waits.
 */
export async function setFormOff(chatId: number, user: { id: number; name: string }, off: boolean): Promise<void> {
  const c = await chatById(chatId);
  if (!c) throw new UserError("That chat is gone.");
  if (c.status === "closed") throw new UserError("This chat has ended.");
  if (c.leadAt) throw new UserError("The visitor has already sent their details.");
  if (c.status === "active" && c.agentId !== user.id) throw new UserError("Another agent is on this chat. Take it over first.");
  if (c.formOff === off) return;
  const [row] = await db.update(schema.webChats).set({ formOff: off, detailsAskedAt: null }).where(eq(schema.webChats.id, chatId)).returning();
  if (off) await addLine(chatId, "system", "No form needed. Just type your message");
  await publishToVisitor(chatId, { t: "form", ...formState(row) });
  await notifyAgents(chatId);
}

/**
 * The visitor's message box as they type, before they press Enter: every agent's portal shows it live, and the last
 * text stays on the chat in case they leave without sending. An email or phone number in it is kept as a partial lead.
 */
export async function saveDraft(c: Chat, text: string): Promise<void> {
  if (c.status === "closed") return;
  // once the form is sent its details stand (a phone written in a sent line still fills an empty one: visitorSays)
  const fill = c.leadAt ? {} : contactsFromDraft(c.draft, text, c);
  await db
    .update(schema.webChats)
    .set({ draft: text, draftAt: text ? new Date() : null, visitorSeenAt: new Date(), ...fill })
    .where(eq(schema.webChats.id, c.id));
  await publish(await agentIds(), { t: "web.typing", chatId: c.id, text });
  if (Object.keys(fill).length) await notifyAgents(c.id);
}

/** The lead form as they fill it in, before they press Start chat: kept so a visitor who leaves can still be reached. */
export async function savePartial(c: Chat, p: WebPartialLead): Promise<void> {
  if (c.leadAt || c.status === "closed") return;
  // a field they have not reached yet keeps what was found in their messages
  const changed = Object.fromEntries(Object.entries(p).filter(([k, v]) => v && c[k as keyof WebPartialLead] !== v)) as Partial<WebPartialLead>;
  if (!Object.keys(changed).length) return;
  await db.update(schema.webChats).set(changed).where(eq(schema.webChats.id, c.id));
  await notifyAgents(c.id);
}

/** A phone, WhatsApp or email link click, a download or a copy on the site. Keeps the last 100. */
export async function addSiteEvent(c: Chat, e: Omit<WebSiteEvent, "at">): Promise<void> {
  const events = [...c.events, { ...e, at: new Date().toISOString() }].slice(-100);
  await db.update(schema.webChats).set({ events }).where(eq(schema.webChats.id, c.id));
  await notifyAgents(c.id);
}

/** An agent's line; with `askDetails` (chatting without the form) the visitor's widget also offers the details card. */
export async function agentSays(chatId: number, userId: number, body: string, askDetails = false): Promise<WebMessage> {
  const c = await chatById(chatId);
  if (!c) throw new UserError("That chat is gone.");
  if (c.status === "closed") throw new UserError("This chat has ended.");
  if (c.agentId !== userId) throw new UserError(c.agentId ? "Another agent is on this chat. Take it over to reply." : "Accept the chat first.");
  const m = await addLine(chatId, "agent", body, userId);
  await markWebRead(chatId, userId, m.id);
  if (askDetails && c.formOff && !c.leadAt) {
    const [row] = await db.update(schema.webChats).set({ detailsAskedAt: new Date() }).where(eq(schema.webChats.id, chatId)).returning();
    await publishToVisitor(chatId, { t: "form", ...formState(row) });
  }
  return m;
}

/**
 * Takes the chat. Only one agent wins a waiting chat (the others' portals stop ringing); `takeOver` moves an active chat
 * to me, for when a colleague is busy or away.
 */
export async function accept(chatId: number, user: { id: number; name: string }, takeOver = false): Promise<void> {
  const [row] = await db
    .update(schema.webChats)
    .set({ status: "active", agentId: user.id, acceptedAt: new Date() })
    .where(and(eq(schema.webChats.id, chatId), takeOver ? and(eq(schema.webChats.status, "active"), ne(schema.webChats.agentId, user.id)) : eq(schema.webChats.status, "waiting")))
    .returning();
  if (!row) {
    const c = await chatById(chatId);
    if (!c) throw new UserError("That chat is gone.");
    if (c.agentId === user.id) return;
    if (c.status === "closed") throw new UserError("This chat has ended.");
    throw new UserError("Someone else has just accepted this chat.");
  }
  const [me] = await db.select({ title: schema.users.jobTitle }).from(schema.users).where(eq(schema.users.id, user.id));
  await addLine(chatId, "system", `${firstName(user.name)} ${takeOver ? "took over" : "joined"} the chat`);
  await publishToVisitor(chatId, { t: "state", status: "active", agent: { name: firstName(user.name), title: me?.title || "Sales" } });
  await notifyAgents(chatId);
}

export async function closeChat(chatId: number, by: "visitor" | "agent", agentName?: string): Promise<void> {
  const [row] = await db
    .update(schema.webChats)
    .set({ status: "closed", closedAt: new Date(), closedBy: by })
    .where(and(eq(schema.webChats.id, chatId), ne(schema.webChats.status, "closed")))
    .returning();
  if (!row) return;
  await addLine(chatId, "system", by === "visitor" ? "The visitor ended the chat" : `${agentName ? firstName(agentName) : "Sales"} ended the chat`);
  await saveSnapshot(chatId);
  await publishToVisitor(chatId, { t: "state", status: "closed", agent: null });
  await notifyAgents(chatId);
}

/**
 * Keeps the whole chat with the visitor's details, pages and rating as one JSON document on the row, so it stays
 * readable as it was even if users or settings change later.
 */
export async function saveSnapshot(chatId: number): Promise<void> {
  const c = await chatById(chatId);
  if (!c) return;
  const agent = await agentOf(c);
  const snapshot = {
    chatId: c.id,
    visitor: { name: c.name, email: c.email, phone: c.phone, company: c.company, leadAt: c.leadAt?.toISOString() ?? null },
    site: { landing: c.pages[0]?.url ?? c.pageUrl, lastPage: c.pageUrl, referrer: c.referrer, pages: c.pages, actions: c.events },
    unsent: c.draft,
    device: { userAgent: c.userAgent, ip: c.ip },
    agent: agent && { id: agent.id, name: agent.name },
    startedAt: c.createdAt.toISOString(),
    acceptedAt: c.acceptedAt?.toISOString() ?? null,
    closedAt: c.closedAt?.toISOString() ?? null,
    closedBy: c.closedBy,
    feedback: { rating: c.rating, tags: c.feedbackTags, comment: c.feedback },
    messages: (await messagesOf(c.id, true)).map((m) => ({ at: m.createdAt, from: m.sender, name: m.name, text: m.body })),
  };
  await db.update(schema.webChats).set({ snapshot }).where(eq(schema.webChats.id, chatId));
}

/** The visitor's stars and feedback after the chat has ended. */
export async function saveFeedback(c: Chat, rating: number, tags: string[], comment: string): Promise<void> {
  if (c.status !== "closed") throw new UserError("Please end the chat first.");
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new UserError("Pick from 1 to 5 stars.");
  const feedbackTags = [...new Set(tags.filter((t) => FEEDBACK_TAGS.includes(t)))];
  await db.update(schema.webChats).set({ rating, feedbackTags, feedback: comment.slice(0, 1000) }).where(eq(schema.webChats.id, c.id));
  await saveSnapshot(c.id);
  await notifyAgents(c.id);
}

export async function markWebRead(chatId: number, userId: number, upTo: number): Promise<void> {
  await db
    .update(schema.webChats)
    .set({ agentLastReadId: sql`GREATEST(${schema.webChats.agentLastReadId}, ${upTo})` })
    .where(and(eq(schema.webChats.id, chatId), eq(schema.webChats.agentId, userId)));
}

/** Visitors waiting for someone (on the site now, or they left their details), for the Chat app's sidebar badge. */
export async function waitingCount(): Promise<number> {
  const c = schema.webChats;
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(c)
    .where(and(eq(c.status, "waiting"), or(worthKeeping, gt(c.visitorSeenAt, new Date(Date.now() - ONLINE_MS)))));
  return row?.n ?? 0;
}

/** The visitor's IP or browser is on the block list. */
const isBlockedSql = sql<boolean>`EXISTS (SELECT 1 FROM web_blocks b WHERE (b.ip <> '' AND b.ip = ${schema.webChats.ip}) OR (b.visitor_key IS NOT NULL AND b.visitor_key = ${schema.webChats.visitorKey}))`;

/**
 * The live Website list (chat popup, ringing, badges): visitors on the site now, chats waiting or going on, and the last
 * week's ended chats worth keeping. Visitors who left without leaving anything drop off the list.
 */
export async function listChats(userId: number): Promise<WebChatSummary[]> {
  const since = new Date(Date.now() - 7 * 86400_000);
  const onlineSince = new Date(Date.now() - ONLINE_MS);
  const c = schema.webChats;
  const rows = await db
    .select({ c, agentName: schema.users.name, blocked: isBlockedSql })
    .from(c)
    .leftJoin(schema.users, eq(schema.users.id, c.agentId))
    .where(
      or(
        eq(c.status, "active"),
        and(eq(c.status, "waiting"), or(worthKeeping, gt(c.visitorSeenAt, onlineSince))),
        and(eq(c.status, "closed"), worthKeeping, gt(c.closedAt, since)),
      ),
    )
    .orderBy(desc(sql`COALESCE(${c.lastMessageAt}, ${c.createdAt})`))
    .limit(150);
  return summarize(rows, userId);
}

/** One chat as a list row (a chat opened from the full list that the live list no longer holds). */
export async function chatSummary(chatId: number, userId: number): Promise<WebChatSummary | null> {
  const c = schema.webChats;
  const rows = await db
    .select({ c, agentName: schema.users.name, blocked: isBlockedSql })
    .from(c)
    .leftJoin(schema.users, eq(schema.users.id, c.agentId))
    .where(eq(c.id, chatId));
  return (await summarize(rows, userId))[0] ?? null;
}

/** Rows a page of the full list holds. */
export const WEB_PAGE_SIZE = 50;

/**
 * The Chat app's full Website list: every chat kept (not only the last week), filtered, waiting first, then live, then
 * ended, newest activity first, a page at a time.
 */
export async function pageChats(userId: number, f: WebListFilter, offset: number): Promise<{ chats: WebChatSummary[]; more: boolean }> {
  const c = schema.webChats;
  const onlineSince = new Date(Date.now() - ONLINE_MS);
  const where: SQL[] = [];
  const add = (cond: SQL | undefined) => {
    if (cond) where.push(cond);
  };
  // "No details" also shows visitors who only browsed (kept a week); otherwise those show only while on the site
  if (f.details !== "none") add(or(eq(c.status, "active"), worthKeeping, and(eq(c.status, "waiting"), gt(c.visitorSeenAt, onlineSince))));
  if (f.status) add(eq(c.status, f.status));
  if (f.site) add(eq(c.site, f.site));
  if (f.place) {
    const [cc, city] = f.place.split("|");
    add(sql`${c.geo}->'ip'->>'countryCode' = ${cc}`);
    if (city) add(sql`${c.geo}->'ip'->>'city' = ${city}`);
  }
  if (f.details === "form") add(isNotNull(c.leadAt));
  if (f.details === "partial") add(sql`(${c.leadAt} IS NULL AND ${hasPartialContact})`);
  if (f.details === "none") add(sql`(${c.leadAt} IS NULL AND NOT ${hasPartialContact})`);
  if (f.details === "free") add(sql`(${c.leadAt} IS NULL AND ${c.formOff})`);
  if (f.agent) add(eq(c.agentId, f.agent));
  if (f.rated === "any") add(isNotNull(c.rating));
  if (f.rated === "good") add(sql`${c.rating} >= 4`);
  if (f.rated === "bad") add(sql`${c.rating} <= 3`);
  if (f.returning) add(sql`COALESCE((${c.client}->>'visits')::int, 1) > 1`);
  if (f.blocked) add(isBlockedSql);
  const q = f.q?.trim();
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    add(
      sql`(${c.name} ILIKE ${like} OR ${c.email} ILIKE ${like} OR ${c.phone} ILIKE ${like} OR ${c.company} ILIKE ${like} OR ${c.pageTitle} ILIKE ${like} OR ${c.pageUrl} ILIKE ${like} OR ${c.ip} ILIKE ${like} OR ${c.geo}->'ip'->>'city' ILIKE ${like} OR ${c.geo}->'ip'->>'country' ILIKE ${like})`,
    );
  }
  const rows = await db
    .select({ c, agentName: schema.users.name, blocked: isBlockedSql })
    .from(c)
    .leftJoin(schema.users, eq(schema.users.id, c.agentId))
    .where(where.length ? and(...where) : undefined)
    .orderBy(sql`CASE ${c.status} WHEN 'waiting' THEN 0 WHEN 'active' THEN 1 ELSE 2 END`, desc(sql`COALESCE(${c.lastMessageAt}, ${c.createdAt})`), desc(c.id))
    .limit(WEB_PAGE_SIZE + 1)
    .offset(Math.max(0, offset));
  return { chats: await summarize(rows.slice(0, WEB_PAGE_SIZE), userId), more: rows.length > WEB_PAGE_SIZE };
}

/** What the full list's filters offer: the websites, places and agents of the chats kept, with counts. */
export async function webFacets(): Promise<WebFacets> {
  const c = schema.webChats;
  const sites = await db
    .select({ value: c.site, n: sql<number>`count(*)::int` })
    .from(c)
    .where(and(ne(c.site, ""), worthKeeping))
    .groupBy(c.site)
    .orderBy(desc(sql`count(*)`));
  const places = await db.execute<{ cc: string; country: string | null; flag: string | null; city: string | null; n: number }>(sql`
    SELECT geo->'ip'->>'countryCode' AS cc, max(geo->'ip'->>'country') AS country, max(geo->'ip'->>'flag') AS flag,
      geo->'ip'->>'city' AS city, count(*)::int AS n
    FROM web_chats WHERE geo->'ip'->>'countryCode' IS NOT NULL AND ${worthKeeping}
    GROUP BY 1, 4 ORDER BY n DESC LIMIT 300`);
  const countries = new Map<string, WebFacets["places"][number]>();
  for (const p of places.rows) {
    const country = countries.get(p.cc) ?? { value: p.cc, label: `${p.flag ? `${p.flag} ` : ""}${p.country ?? p.cc}`, n: 0, cities: [] };
    country.n += p.n;
    if (p.city) country.cities.push({ value: `${p.cc}|${p.city}`, label: p.city, n: p.n });
    countries.set(p.cc, country);
  }
  const agents = await db
    .select({ id: schema.users.id, name: schema.users.name, n: sql<number>`count(*)::int` })
    .from(c)
    .innerJoin(schema.users, eq(schema.users.id, c.agentId))
    .groupBy(schema.users.id, schema.users.name)
    .orderBy(asc(schema.users.name));
  return { sites, places: [...countries.values()].sort((a, b) => b.n - a.n), agents };
}

type ListRow = { c: Chat; agentName: string | null; blocked: boolean };

/** List rows: the last line of each, and my unread count on the chats I am on. */
async function summarize(rows: ListRow[], userId: number): Promise<WebChatSummary[]> {
  if (!rows.length) return [];
  const c = schema.webChats;
  const ids = rows.map((r) => r.c.id);
  const last = await db.execute<{ chat_id: number; sender: WebMessage["sender"]; body: string }>(sql`
    SELECT DISTINCT ON (chat_id) chat_id, sender, body FROM web_chat_messages
    WHERE chat_id IN (${sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `,
    )}) AND sender <> 'system'
    ORDER BY chat_id, id DESC`);
  const unread = await db
    .select({ chatId: schema.webChatMessages.chatId, n: sql<number>`count(*)::int` })
    .from(schema.webChatMessages)
    .innerJoin(c, eq(c.id, schema.webChatMessages.chatId))
    .where(and(inArray(c.id, ids), eq(c.agentId, userId), ne(c.status, "closed"), eq(schema.webChatMessages.sender, "visitor"), gt(schema.webChatMessages.id, c.agentLastReadId)))
    .groupBy(schema.webChatMessages.chatId);
  const lastOf = new Map(last.rows.map((r) => [r.chat_id, r]));
  const unreadOf = new Map(unread.map((r) => [r.chatId, r.n]));
  return rows.map(({ c: row, agentName, blocked }) => {
    const l = lastOf.get(row.id);
    return {
      id: row.id,
      status: row.status,
      lead: row.leadAt ? { name: row.name, email: row.email, phone: row.phone, company: row.company } : null,
      pageUrl: row.pageUrl,
      pageTitle: row.pageTitle,
      referrer: row.referrer,
      online: isOnline(row),
      agent: row.agentId && agentName ? { id: row.agentId, name: agentName } : null,
      lastPreview: l ? webPreview(l) : "",
      lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
      unread: unreadOf.get(row.id) ?? 0,
      createdAt: row.createdAt.toISOString(),
      closedAt: row.closedAt?.toISOString() ?? null,
      rating: row.rating,
      dealId: row.dealId,
      place: placeOf(row),
      visits: row.client?.visits ?? 1,
      site: row.site,
      partial: partialOf(row),
      heat: heatOf(row),
      formOff: row.formOff,
      blocked: !!blocked,
    };
  });
}

// ---------- blocking visitors who are not genuine ----------

/** The block list stops the widget for an IP address or one browser: no chat, no ringing (the site itself still works). */
export async function isBlocked(ip: string, visitorKey: string): Promise<boolean> {
  const b = schema.webBlocks;
  const conds = [ip ? eq(b.ip, ip) : undefined, visitorKey ? eq(b.visitorKey, visitorKey) : undefined].filter((x): x is SQL => !!x);
  if (!conds.length) return false;
  const [row] = await db
    .select({ id: b.id })
    .from(b)
    .where(or(...conds))
    .limit(1);
  return !!row;
}

/** Blocks the visitor of a chat by IP address or by browser, and ends their open chat. */
export async function blockVisitor(chatId: number, by: "ip" | "browser", reason: string, user: { id: number; name: string }): Promise<void> {
  const c = await chatById(chatId);
  if (!c) throw new UserError("That chat is gone.");
  if (by === "ip" && !c.ip) throw new UserError("This chat has no IP address to block.");
  if (by === "browser" && !c.visitorKey) throw new UserError("This visitor's browser sent no id; block the IP address instead.");
  if (await isBlocked(by === "ip" ? c.ip : "", by === "browser" ? (c.visitorKey ?? "") : "")) throw new UserError("Already blocked.");
  await db.insert(schema.webBlocks).values({
    ip: by === "ip" ? c.ip : "",
    visitorKey: by === "browser" ? c.visitorKey : null,
    reason: reason.slice(0, 300),
    chatId: c.id,
    userId: user.id,
  });
  if (c.status !== "closed") await closeChat(c.id, "agent", user.name);
  await notifyAgents(c.id);
}

/**
 * The block that keeps this visitor out, counted as one more refused visit (the admin sees "tried 3×, iPhone, /cart"),
 * or null when they may chat.
 */
export async function refusingBlock(ip: string, visitorKey: string, seen: { device: string; page: string } | null): Promise<number | null> {
  const b = schema.webBlocks;
  const conds = [ip ? eq(b.ip, ip) : undefined, visitorKey ? eq(b.visitorKey, visitorKey) : undefined].filter((x): x is SQL => !!x);
  if (!conds.length) return null;
  const [row] = await db.select({ id: b.id }).from(b).where(or(...conds)).limit(1);
  if (!row || !seen) return row?.id ?? null;
  await db
    .update(b)
    .set({ hits: sql`${b.hits} + 1`, lastHitAt: new Date(), lastDevice: seen.device.slice(0, 120), lastPage: seen.page.slice(0, 300) })
    .where(eq(b.id, row.id));
  return row.id;
}

export async function unblock(blockId: number): Promise<void> {
  await db.delete(schema.webBlocks).where(eq(schema.webBlocks.id, blockId));
}

export async function listBlocks(): Promise<WebBlock[]> {
  const b = schema.webBlocks;
  const rows = await db
    .select({ id: b.id, ip: b.ip, visitorKey: b.visitorKey, reason: b.reason, chatId: b.chatId, by: schema.users.name, at: b.createdAt, hits: b.hits, lastHitAt: b.lastHitAt, lastDevice: b.lastDevice, lastPage: b.lastPage })
    .from(b)
    .leftJoin(schema.users, eq(schema.users.id, b.userId))
    .orderBy(desc(b.createdAt));
  return rows.map((r) => ({
    id: r.id,
    ip: r.ip,
    browser: !!r.visitorKey,
    reason: r.reason,
    chatId: r.chatId,
    by: r.by ?? "",
    at: r.at.toISOString(),
    hits: r.hits,
    lastHitAt: r.lastHitAt?.toISOString() ?? null,
    lastDevice: r.lastDevice,
    lastPage: r.lastPage,
  }));
}

/** How the visitor's IP and browser have behaved: chats opened, and in how many they wrote or left their details. */
async function visitorRecord(c: Chat): Promise<WebVisitorInfo["record"]> {
  const w = schema.webChats;
  const same = [c.ip ? eq(w.ip, c.ip) : undefined, c.visitorKey ? eq(w.visitorKey, c.visitorKey) : undefined].filter((x): x is SQL => !!x);
  if (!same.length) return { chats: 1, engaged: 0, blocked: false };
  const [row] = await db
    .select({
      chats: sql<number>`count(*)::int`,
      engaged: sql<number>`(count(*) FILTER (WHERE ${w.leadAt} IS NOT NULL OR ${hasPartialContact} OR EXISTS (SELECT 1 FROM web_chat_messages m WHERE m.chat_id = ${w.id} AND m.sender = 'visitor')))::int`,
    })
    .from(w)
    .where(or(...same));
  return { chats: row?.chats ?? 1, engaged: row?.engaged ?? 0, blocked: await isBlocked(c.ip, c.visitorKey ?? "") };
}

/** "Get B2B pricing" on a site opened the chat: what the visitor was looking at (industry, product, page). */
export async function saveContext(c: Chat, context: Record<string, string>): Promise<void> {
  await db
    .update(schema.webChats)
    .set({ context: { ...c.context, ...context } })
    .where(eq(schema.webChats.id, c.id));
  await notifyAgents(c.id);
}
