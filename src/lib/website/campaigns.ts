import "server-only";
import { and, desc, eq, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { siteDb, siteSchema } from "@/db/site";
import { audit } from "@/lib/audit";
import { campaignChecks, campaignState, contentSchema, normalizeContent, themeColors, type CampaignContent, type CampaignSection } from "./campaign-core";
import { productIdsByMpn } from "./catalog";
import { liveCollections } from "./collections";
import { previewTokenOk } from "./collections-core";
import { CAMPAIGN_THEMES, CONTRACT_VERSION, type SiteCampaignCard, type SiteCampaignPage, type SiteCampaignSection, type SiteCampaignsResponse, type SiteProductSummary } from "./contract";
import { renderMarkdown, slugify } from "./markdown";
import { campaignFolder } from "./media-library";
import { imageRef, publicCategories, ruleProducts } from "./site-catalog";
import type { SiteCheck } from "./types";

/**
 * Campaigns (Website › Campaigns, /offers/{slug}). The builder auto-saves `draft`; Publish (admins) copies it to
 * `content`, so a live page only changes when an admin publishes. Products are resolved when the page is built, from
 * the live catalogue, so prices and stock are always the products' own. Every change is in the ZeronixOS audit_log as
 * website.campaign.*.
 */

const T = siteSchema.siteCampaigns;
type Row = typeof T.$inferSelect;

export type CampaignStatus = "draft" | "published" | "archived";

const summaryOf = (r: Pick<Row, "name" | "slug" | "status">) => `${r.name} (/offers/${r.slug}, ${r.status})`;

/** Ended offers stay on the hub for a year: the address is reused next season. */
const HUB_ENDED_DAYS = 365;

// ---------- building a page ----------

const button = (b: { label: string; href: string }) => (b.label.trim() && b.href.trim() ? { label: b.label.trim(), href: b.href.trim() } : null);

async function sectionProducts(s: Extract<CampaignSection, { type: "products" }>): Promise<(SiteProductSummary & { id: number })[]> {
  if (s.source === "collection") {
    const live = (await liveCollections()).find((l) => l.row.slug === s.collection);
    return live ? live.products.slice(0, s.rule.limit) : [];
  }
  const { ids } = await productIdsByMpn(s.pickMpns);
  return ruleProducts({ ...s.rule, pick: ids }, { everything: true });
}

/** Category or brand tiles with live counts and a picture; unknown or empty ones are left out. */
async function tiles(kind: "categories" | "brands", slugs: string[]) {
  if (!slugs.length) return [];
  if (kind === "categories") {
    const { categories } = await publicCategories();
    return slugs.flatMap((slug) => {
      const c = categories.find((x) => x.slug === slug);
      return c ? [{ href: `/products/${c.slug}`, title: c.name, count: c.count, image: c.image?.src ?? null, icon: c.icon }] : [];
    });
  }
  const rows = await siteDb.execute<{ slug: string; name: string; logo: number | null; count: number }>(sql`
    select b.slug, b.name, b.logo_file_id as logo, (select count(*)::int from site_products p where p.brand_id = b.id and p.status = 'published') as count
    from site_brands b where b.status = 'published' and b.slug = any(${`{${slugs.map((x) => `"${x.replace(/"/g, "")}"`).join(",")}}`}::text[])`);
  return slugs.flatMap((slug) => {
    const b = rows.rows.find((x) => x.slug === slug);
    return b ? [{ href: `/brands/${b.slug}`, title: b.name, count: Number(b.count), image: b.logo ? `/media/${b.logo}` : null, icon: "" }] : [];
  });
}

/** The sections visitors see, with products, pictures and tiles filled in. Hidden sections are left out. */
export async function resolveSections(content: CampaignContent): Promise<{ sections: SiteCampaignSection[]; counts: Record<string, number> }> {
  const counts: Record<string, number> = {};
  const sections = await Promise.all(
    content.sections
      .filter((s) => !s.hidden)
      .map(async (s): Promise<SiteCampaignSection> => {
        const base = { id: s.id, heading: s.heading.trim(), subheading: s.subheading.trim(), layout: s.layout };
        switch (s.type) {
          case "hero":
            return { ...base, type: "hero", tag: s.tag, title: s.title, text: s.text, image: imageRef(s.image, s.title), imageMobile: imageRef(s.imageMobile, s.title), button: button(s.button), countdown: s.countdown, snow: s.snow };
          case "products": {
            const found = await sectionProducts(s);
            counts[s.id] = found.length;
            return { ...base, type: "products", products: found.map(({ id, ...p }) => (void id, p)), display: s.display, badge: s.badge.trim(), more: button(s.more) };
          }
          case "banners":
            return { ...base, type: "banners", items: s.items.map((b) => ({ image: imageRef(b.image), imageMobile: imageRef(b.imageMobile), href: b.href, alt: b.image?.alt ?? "" })) };
          case "chips":
            return { ...base, type: "chips", items: s.items.flatMap((c) => button(c) ?? []) };
          case "tiles":
            return { ...base, type: "tiles", kind: s.kind, items: await tiles(s.kind, s.slugs) };
          case "text":
            return { ...base, type: "text", html: renderMarkdown(s.md), image: imageRef(s.image), imageSide: s.imageSide, button: button(s.button) };
          case "trust":
            return { ...base, type: "trust", items: s.items.filter((i) => i.title.trim()) };
          case "faq":
            return { ...base, type: "faq", items: s.items.filter((i) => i.q.trim() && i.a.trim()) };
          case "countdown":
            return { ...base, type: "countdown", label: s.label };
          case "cta":
            return { ...base, type: "cta", text: s.text, button: button(s.button) };
        }
      }),
  );
  return { sections, counts };
}

function card(row: Row, content: CampaignContent, now: Date): SiteCampaignCard {
  const state = campaignState(row.status, content.startsAt, content.endsAt, now);
  const hero = content.sections.find((s) => s.type === "hero" && !s.hidden);
  return {
    slug: row.slug,
    name: row.name,
    title: content.title || row.name,
    summary: content.summary,
    state: state === "archived" ? "ended" : state,
    startsAt: content.startsAt,
    endsAt: content.endsAt,
    image: imageRef(content.seo.image) ?? (hero?.type === "hero" ? imageRef(hero.image, content.title) : null),
    theme: content.theme.preset,
  };
}

async function page(row: Row, content: CampaignContent, preview: boolean, now: Date): Promise<SiteCampaignPage> {
  const [{ sections }, all] = await Promise.all([resolveSections(content), publishedRows()]);
  const c = card(row, content, now);
  return {
    contract: CONTRACT_VERSION,
    ...c,
    colors: themeColors(content.theme),
    effect: CAMPAIGN_THEMES[content.theme.preset].effect,
    sections,
    seo: { title: content.seo.title || undefined, description: content.seo.description || undefined },
    // an ended offer stays in search: the same address comes back next season
    indexable: !preview && row.status === "published" && Boolean(content.title.trim() && content.summary.trim()),
    updatedAt: (row.publishedAt ?? row.updatedAt).toISOString(),
    others: all
      .filter((r) => r.id !== row.id)
      .map((r) => card(r, r.content!, now))
      .filter((x) => x.state === "live" || x.state === "upcoming")
      .slice(0, 6),
    ...(preview ? { preview: true } : {}),
  };
}

const publishedRows = () =>
  siteDb
    .select()
    .from(T)
    .where(and(eq(T.status, "published"), isNotNull(T.content)))
    .orderBy(desc(T.startsAt));

/** /offers/{slug}: the live copy for everybody; the draft with a valid preview token (the builder's preview). */
export async function publicCampaign(slug: string, previewToken?: string | null, now = new Date()): Promise<SiteCampaignPage | null> {
  const [row] = await siteDb.select().from(T).where(eq(T.slug, slug));
  if (!row) return null;
  if (previewToken) {
    if (!previewTokenOk(process.env.SITE_API_KEY ?? "", `campaign:${row.id}`, previewToken)) return null;
    // the preview shows it as published would, so the states and countdowns can be checked
    return page({ ...row, status: "published" }, normalizeContent(row.draft), true, now);
  }
  if (row.status !== "published" || !row.content) return null;
  return page(row, normalizeContent(row.content), false, now);
}

/** /offers, the sitemap, llms.txt and the home strip: live first, then upcoming, then ended in the last year. */
export async function publicCampaigns(now = new Date()): Promise<SiteCampaignsResponse> {
  const rows = await publishedRows();
  const rank = { live: 0, upcoming: 1, ended: 2, draft: 3 } as const;
  const cards = rows
    .map((r) => ({ r, c: card(r, normalizeContent(r.content), now) }))
    .filter(({ c }) => c.state !== "ended" || !c.endsAt || now.getTime() - new Date(c.endsAt).getTime() < HUB_ENDED_DAYS * 86400_000)
    .sort((a, b) => rank[a.c.state] - rank[b.c.state]);
  const promoted = cards.find(({ r, c }) => r.promoteHome && c.state === "live");
  const colors = promoted ? themeColors(normalizeContent(promoted.r.content).theme) : null;
  return {
    contract: CONTRACT_VERSION,
    campaigns: cards.map(({ c }) => c),
    home: promoted && colors ? { slug: promoted.c.slug, title: promoted.c.title, stripText: normalizeContent(promoted.r.content).stripText || promoted.c.title, endsAt: promoted.c.endsAt, primary: colors.primary, onPrimary: colors.onPrimary } : null,
  };
}

/** The categories and brands with the most published products, for the "Full page" start (fullTemplate). */
export async function templateSlugs(): Promise<{ categories: string[]; brands: string[] }> {
  const C = siteSchema.siteCategories;
  const B = siteSchema.siteBrands;
  const P = siteSchema.siteProducts;
  const n = sql<number>`count(${P.id})::int`;
  const [cats, brands] = await Promise.all([
    siteDb.select({ slug: C.slug, n }).from(C).innerJoin(P, and(eq(P.categoryId, C.id), eq(P.status, "published"))).where(eq(C.status, "published")).groupBy(C.id).orderBy(desc(n)).limit(6),
    siteDb.select({ slug: B.slug, n }).from(B).innerJoin(P, and(eq(P.brandId, B.id), eq(P.status, "published"))).groupBy(B.id).orderBy(desc(n)).limit(8),
  ]);
  return { categories: cats.map((c) => c.slug), brands: brands.map((b) => b.slug) };
}

/** Every published offer for the sitemap and the proxy's page list: ended ones keep their address for next year. */
export async function campaignSitemap(now = new Date()) {
  return (await publishedRows()).map((r) => {
    const content = normalizeContent(r.content);
    const c = card(r, content, now);
    return { slug: r.slug, updatedAt: r.publishedAt ?? r.updatedAt, image: c.image, indexable: Boolean(content.title.trim() && content.summary.trim()) };
  });
}

/** Slugs of published campaigns whose start or end passed in (from, to]: the worker refreshes the site for them. */
export async function campaignsTurnedBetween(from: Date, to: Date): Promise<string[]> {
  const f = from.toISOString();
  const t = to.toISOString();
  const rows = await siteDb
    .select({ slug: T.slug })
    .from(T)
    .where(and(eq(T.status, "published"), or(sql`${T.startsAt} > ${f}::timestamptz and ${T.startsAt} <= ${t}::timestamptz`, sql`${T.endsAt} > ${f}::timestamptz and ${T.endsAt} <= ${t}::timestamptz`)));
  return rows.map((r) => r.slug);
}

// ---------- Website › Campaigns ----------

export async function listCampaigns(now = new Date()) {
  const rows = await siteDb.select().from(T).orderBy(desc(T.updatedAt));
  return rows.map((r) => {
    const live = r.content ? normalizeContent(r.content) : null;
    const draft = normalizeContent(r.draft);
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      status: r.status,
      state: campaignState(r.status, live?.startsAt ?? draft.startsAt, live?.endsAt ?? draft.endsAt, now),
      startsAt: (live ?? draft).startsAt,
      endsAt: (live ?? draft).endsAt,
      theme: (live ?? draft).theme.preset,
      promoteHome: r.promoteHome,
      /** The draft has changes the live page does not show yet. */
      unpublished: r.status === "published" && JSON.stringify(normalizeContent(r.content)) !== JSON.stringify(draft),
      updatedAt: r.updatedAt,
    };
  });
}

export async function getCampaign(id: number) {
  const [row] = await siteDb.select().from(T).where(eq(T.id, id));
  return row ? { ...row, draft: normalizeContent(row.draft), content: row.content ? normalizeContent(row.content) : null } : null;
}

/** The builder's checks for the draft as saved. */
export async function draftChecks(name: string, slug: string, content: CampaignContent): Promise<SiteCheck[]> {
  const { counts } = await resolveSections(content);
  return campaignChecks({ name, slug, content, productCounts: counts });
}

async function freeSlug(base: string, exceptId?: number): Promise<string> {
  const taken = new Set((await siteDb.select({ slug: T.slug }).from(T).where(exceptId ? ne(T.id, exceptId) : undefined)).map((r) => r.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

/** A new draft campaign with its own media folder (Campaigns › {name}). Returns the id. */
export async function createCampaign(input: { name: string; slug: string; content: CampaignContent }, userId: number | null): Promise<number> {
  const content = contentSchema.parse(input.content);
  const slug = await freeSlug(slugify(input.slug || input.name));
  const folder = await campaignFolder(input.name, userId);
  const [row] = await siteDb.insert(T).values({ slug, name: input.name, draft: content, mediaFolderId: folder, createdBy: userId, updatedBy: userId }).returning();
  await audit(db, { userId, action: "website.campaign.create", entity: "site_campaign", entityId: row.id, summary: summaryOf(row) });
  return row.id;
}

/**
 * The builder's auto-save: the draft only (the live page does not change). The address can change only until the first
 * publish, so a link already shared never breaks.
 */
export async function saveCampaignDraft(id: number, input: { name: string; slug: string; content: CampaignContent }, userId: number): Promise<{ slug: string; updatedAt: Date }> {
  const [cur] = await siteDb.select({ publishedAt: T.publishedAt, slug: T.slug, updatedAt: T.updatedAt }).from(T).where(eq(T.id, id));
  if (!cur) throw new Error("This campaign no longer exists.");
  const content = contentSchema.parse(input.content);
  const slug = cur.publishedAt ? cur.slug : slugify(input.slug || input.name);
  const [row] = await siteDb.update(T).set({ name: input.name, slug, draft: content, updatedBy: userId, updatedAt: new Date() }).where(eq(T.id, id)).returning();
  // auto-save runs every few seconds: one audit row per editing session (the draft was quiet for 10 minutes before)
  if (Date.now() - cur.updatedAt.getTime() > 10 * 60_000) await audit(db, { userId, action: "website.campaign.update", entity: "site_campaign", entityId: id, summary: summaryOf(row) });
  return { slug: row.slug, updatedAt: row.updatedAt };
}

/** Publish (draft → live, with its dates), unpublish (draft) or archive. The caller checks that the user is an admin. */
export async function setCampaignStatus(ids: number[], status: CampaignStatus, userId: number): Promise<Row[]> {
  if (!ids.length) return [];
  const out: Row[] = [];
  for (const id of ids) {
    const [cur] = await siteDb.select().from(T).where(eq(T.id, id));
    if (!cur) continue;
    const patch =
      status === "published"
        ? (() => {
            const content = normalizeContent(cur.draft);
            return { status, content, startsAt: content.startsAt ? new Date(content.startsAt) : null, endsAt: content.endsAt ? new Date(content.endsAt) : null, publishedAt: new Date() };
          })()
        : { status };
    const [row] = await siteDb.update(T).set({ ...patch, updatedBy: userId }).where(eq(T.id, id)).returning();
    out.push(row);
    await audit(db, { userId, action: `website.campaign.${status === "published" ? "publish" : status === "archived" ? "archive" : "unpublish"}`, entity: "site_campaign", entityId: row.id, summary: summaryOf(row) });
  }
  return out;
}

/** On or off the home page strip (admins). Only one campaign is promoted at a time. */
export async function setCampaignHome(id: number, on: boolean, userId: number): Promise<void> {
  if (on) await siteDb.update(T).set({ promoteHome: false }).where(and(eq(T.promoteHome, true), ne(T.id, id)));
  const [row] = await siteDb.update(T).set({ promoteHome: on }).where(eq(T.id, id)).returning();
  if (row) await audit(db, { userId, action: on ? "website.campaign.home_on" : "website.campaign.home_off", entity: "site_campaign", entityId: id, summary: summaryOf(row) });
}

/** A draft copy (the draft content, new address "-copy"). Returns the new id. */
export async function duplicateCampaign(id: number, userId: number): Promise<number> {
  const row = await getCampaign(id);
  if (!row) throw new Error("This campaign no longer exists.");
  const slug = await freeSlug(`${row.slug}-copy`);
  const [copy] = await siteDb
    .insert(T)
    .values({ slug, name: `${row.name} (copy)`, draft: row.draft, mediaFolderId: row.mediaFolderId, status: "draft", createdBy: userId, updatedBy: userId })
    .returning();
  await audit(db, { userId, action: "website.campaign.duplicate", entity: "site_campaign", entityId: copy.id, summary: `${summaryOf(copy)} copied from ${row.id}` });
  return copy.id;
}

/** Campaign ids, for the bulk actions. */
export async function campaignsByIds(ids: number[]) {
  return ids.length ? siteDb.select({ id: T.id, name: T.name }).from(T).where(inArray(T.id, ids)) : [];
}
