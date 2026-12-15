import "server-only";
import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { countryName } from "@/lib/countries";
import { z } from "zod";
import { siteDb, siteSchema } from "@/db/site";
import { classifySource } from "./traffic";
import { effectivePrice, EXPORT_SHIPPING_LABEL, requestDetailsSchema, requestReference } from "./store-core";
import type { SiteQuoteItem, SiteRequestDetails } from "./types";

/**
 * "Get B2B pricing" requests from the public site (WEBSITE-PLAN.md section 7). They land in Website › Leads; a person
 * turns a real one into a CRM lead (the same way "Save to leads" works for chats) or marks it as spam.
 */

const text = (max: number) => z.string().trim().max(max);

export const quoteSchema = z.object({
  name: text(120).min(2, "Please enter your name"),
  company: text(160),
  email: z.email("Please enter a valid email address").max(200),
  phone: text(40).refine((v) => !v || /^[+\d][\d\s()-]{5,}$/.test(v), "Please enter a valid phone number"),
  users: z.number().int().min(1).max(100_000).nullable(),
  budget: text(80),
  timeline: text(80),
  notes: text(3000),
  industry: text(90),
  items: z.array(z.object({ slug: text(120).optional(), name: text(200).min(1), qty: z.number().int().min(1).max(10_000) })).max(30),
  sourcePage: text(500),
  cta: text(120),
  utm: z.record(z.string().max(20), text(200)).default({}),
  /** First touch, from the visitor's own browser: the first page they opened and the site that sent them. */
  landingPath: text(300).default(""),
  firstReferrer: text(500).default(""),
  visitorKey: text(64),
  /** The unticked "weekly product news" box (Phase 6): true = they asked for the newsletter. */
  newsletter: z.boolean().default(false),
  /** The signed ?r= from a cold email's /connect link (lib/connect-token.ts); "" for everyone else. */
  ref: text(80).default(""),
  /** International order request from the cart (owner 2026-12-13): the delivery side; absent for a B2B pricing form. */
  export: requestDetailsSchema.optional(),
  /** Made once by the request form, so a double click or a retry gives the same request. */
  requestKey: z.uuid().optional(),
});

export type QuoteInput = z.infer<typeof quoteSchema>;

export async function createQuoteRequest(input: QuoteInput, site: string): Promise<number> {
  const slugs = input.items.flatMap((i) => (i.slug ? [i.slug] : []));
  const found = slugs.length ? await siteDb.select({ id: siteSchema.siteProducts.id, slug: siteSchema.siteProducts.slug, name: siteSchema.siteProducts.name }).from(siteSchema.siteProducts).where(inArray(siteSchema.siteProducts.slug, slugs)) : [];
  const items: SiteQuoteItem[] = input.items.map((i) => {
    const p = found.find((x) => x.slug === i.slug);
    return { productId: p?.id, name: p?.name ?? i.name, qty: i.qty };
  });
  const [row] = await siteDb
    .insert(siteSchema.siteQuoteRequests)
    .values({
      site,
      industry: input.industry,
      items,
      sourcePage: input.sourcePage,
      cta: input.cta,
      name: input.name,
      company: input.company,
      email: input.email.toLowerCase(),
      phone: input.phone,
      users: input.users,
      budget: input.budget,
      timeline: input.timeline,
      notes: input.notes,
      utm: input.utm,
      landingPath: input.landingPath.startsWith("/") ? input.landingPath : "",
      firstReferrer: input.firstReferrer,
      source: classifySource(input.firstReferrer, input.utm, site),
      visitorKey: input.visitorKey,
    })
    .returning({ id: siteSchema.siteQuoteRequests.id });
  return row.id;
}

/** A stored international order request, in the shape the reply, the emails and the alert use. */
export type OrderRequest = { id: number; reference: string; name: string; company: string; email: string; phone: string; notes: string; items: SiteQuoteItem[]; details: SiteRequestDetails; createdAt: Date };

const asRequest = (r: typeof siteSchema.siteQuoteRequests.$inferSelect): OrderRequest => ({ id: r.id, reference: r.reference, name: r.name, company: r.company, email: r.email, phone: r.phone, notes: r.notes, items: r.items, details: r.details as SiteRequestDetails, createdAt: r.createdAt });

/**
 * Stores an international order request. Every item is priced again from the database (the browser's prices are never
 * used): published products only, the website price incl. VAT, or none for quote-only products. The same requestKey
 * always gives the same request back, with created false, so the emails and the alert go out once.
 */
/** A request already stored under this key (a retry of the same submit), or null. */
export async function requestByKey(key: string | undefined): Promise<OrderRequest | null> {
  if (!key) return null;
  const [r] = await siteDb.select().from(siteSchema.siteQuoteRequests).where(eq(siteSchema.siteQuoteRequests.requestKey, key));
  return r ? asRequest(r) : null;
}

export async function createOrderRequest(input: QuoteInput & { export: NonNullable<QuoteInput["export"]> }, site: string, customerId: number | null): Promise<{ request: OrderRequest; created: boolean } | { problem: string }> {
  const R = siteSchema.siteQuoteRequests;
  const byKey = async () => (input.requestKey ? (await siteDb.select().from(R).where(eq(R.requestKey, input.requestKey)))[0] : undefined);
  const before = await byKey();
  if (before) return { request: asRequest(before), created: false };

  const slugs = [...new Set(input.items.flatMap((i) => (i.slug ? [i.slug] : [])))];
  const P = siteSchema.siteProducts;
  const found = slugs.length ? await siteDb.select({ id: P.id, slug: P.slug, name: P.name, mpn: P.mpn, status: P.status, priceMode: P.priceMode, listPrice: P.listPrice, salePrice: P.salePrice, saleStartsAt: P.saleStartsAt, saleEndsAt: P.saleEndsAt }).from(P).where(inArray(P.slug, slugs)) : [];
  const items: SiteQuoteItem[] = [];
  for (const i of input.items) {
    const p = found.find((x) => x.slug === i.slug && x.status === "published");
    if (!p) continue;
    const same = items.find((x) => x.productId === p.id);
    if (same) same.qty = Math.min(10_000, same.qty + i.qty);
    else items.push({ productId: p.id, name: p.name, mpn: p.mpn ?? "", qty: i.qty, unitPrice: p.priceMode === "public" && p.listPrice ? effectivePrice(p).price : null });
  }
  if (!items.length) return { problem: "The items in your cart are no longer available. Please add them again." };
  const subtotal = (items.reduce((s, i) => s + Math.round(Number(i.unitPrice ?? 0) * 100) * i.qty, 0) / 100).toFixed(2);
  const details: SiteRequestDetails = { ...input.export, subtotal };

  const [row] = await siteDb
    .insert(R)
    .values({
      site,
      kind: "export",
      items,
      details,
      requestKey: input.requestKey ?? null,
      customerId,
      sourcePage: input.sourcePage,
      cta: input.cta || "Submit order request",
      name: input.name,
      company: input.company,
      email: input.email.toLowerCase(),
      phone: input.phone,
      users: null,
      budget: "",
      timeline: "",
      notes: input.notes,
      industry: "",
      utm: input.utm,
      landingPath: input.landingPath.startsWith("/") ? input.landingPath : "",
      firstReferrer: input.firstReferrer,
      source: classifySource(input.firstReferrer, input.utm, site),
      visitorKey: input.visitorKey,
    })
    .onConflictDoNothing({ target: R.requestKey })
    .returning();
  // two clicks at the same moment: the other one stored it
  if (!row) {
    const other = await byKey();
    if (other) return { request: asRequest(other), created: false };
    throw new Error("order request not stored");
  }
  const reference = requestReference(row.id);
  await siteDb.update(R).set({ reference }).where(eq(R.id, row.id));
  return { request: asRequest({ ...row, reference }), created: true };
}

/** Website › Leads filters: only international order requests, and of those one destination country. */
export type LeadFilter = { kind?: "export"; country?: string };

function leadWhere(f: LeadFilter): SQL | undefined {
  const R = siteSchema.siteQuoteRequests;
  return and(f.kind ? eq(R.kind, f.kind) : undefined, f.kind && f.country ? sql`${R.details}->>'country' = ${f.country}` : undefined);
}

export async function listQuoteRequests(status: "new" | "converted" | "spam", page = 1, pageSize = 50, filter: LeadFilter = {}) {
  return siteDb
    .select({ r: siteSchema.siteQuoteRequests, industryName: siteSchema.siteIndustries.name })
    .from(siteSchema.siteQuoteRequests)
    .leftJoin(siteSchema.siteIndustries, eq(siteSchema.siteIndustries.slug, siteSchema.siteQuoteRequests.industry))
    .where(and(eq(siteSchema.siteQuoteRequests.status, status), leadWhere(filter)))
    .orderBy(desc(siteSchema.siteQuoteRequests.createdAt), desc(siteSchema.siteQuoteRequests.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
}

export async function quoteCounts(filter: LeadFilter = {}): Promise<Record<string, number>> {
  const rows = await siteDb.select({ status: siteSchema.siteQuoteRequests.status, n: sql<number>`count(*)::int` }).from(siteSchema.siteQuoteRequests).where(leadWhere(filter)).groupBy(siteSchema.siteQuoteRequests.status);
  return Object.fromEntries(rows.map((r) => [r.status, r.n]));
}

/** The destination countries of international requests, most requests first (the country filter). */
export async function requestCountries(): Promise<string[]> {
  const R = siteSchema.siteQuoteRequests;
  const rows = await siteDb.select({ c: sql<string>`${R.details}->>'country'`, n: sql<number>`count(*)::int` }).from(R).where(eq(R.kind, "export")).groupBy(sql`1`).orderBy(sql`2 desc`);
  return rows.map((r) => r.c).filter(Boolean);
}

export async function getQuoteRequest(id: number) {
  const [row] = await siteDb.select().from(siteSchema.siteQuoteRequests).where(eq(siteSchema.siteQuoteRequests.id, id));
  return row ?? null;
}

/** The deal's requirement for an international order request: every line, the destination, shipping and contacts. */
export function exportRequirement(r: { reference: string; items: SiteQuoteItem[]; details: SiteRequestDetails | Record<string, never>; notes: string }): string {
  const d = r.details as SiteRequestDetails;
  const a = d.agent ?? { company: "", contact: "", phone: "", address: "" };
  const aed = (v: string | number) => `AED ${Number(v).toFixed(2)}`;
  return [
    `International order request ${r.reference}. No payment taken; prices are website prices incl. VAT at the time.`,
    r.items.map((i) => `${i.qty} × ${i.name}${i.mpn ? ` (${i.mpn})` : ""}: ${i.unitPrice ? `${aed(i.unitPrice)} each` : "price on request"}`).join("\n"),
    `Estimated product subtotal: ${aed(d.subtotal ?? 0)}. Export shipping, VAT and duties to be confirmed in the quote.`,
    [`Destination: ${[d.address, d.city, d.postalCode, countryName(d.country)].filter(Boolean).join(", ")}`, `Shipping: ${EXPORT_SHIPPING_LABEL[d.shipping] ?? d.shipping}`, d.shipping === "agent" && (a.company || a.contact || a.phone || a.address) ? `Cargo agent in Dubai: ${[a.company, a.contact, a.phone, a.address].filter(Boolean).join(", ")}` : ""].filter(Boolean).join("\n"),
    [d.customerType === "business" ? "Business customer" : "Individual", d.taxNumber ? `Tax number: ${d.taxNumber}` : "", d.whatsapp ? `WhatsApp: ${d.whatsapp}` : ""].filter(Boolean).join(" · "),
    r.notes,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The deal's requirement text: what they asked for, for whom and when. */
export function quoteRequirement(r: { items: SiteQuoteItem[]; users: number | null; budget: string; timeline: string; notes: string; industry: string }, industryName?: string | null): string {
  return [
    r.items.length ? r.items.map((i) => `${i.qty} × ${i.name}`).join("\n") : "",
    [industryName || r.industry ? `Industry: ${industryName || r.industry}` : "", r.users ? `Users: ${r.users}` : "", r.budget ? `Budget: ${r.budget}` : "", r.timeline ? `Needed: ${r.timeline}` : ""].filter(Boolean).join(" · "),
    r.notes,
  ]
    .filter(Boolean)
    .join("\n\n");
}
