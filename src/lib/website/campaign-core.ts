import { z } from "zod";
import { BLANK_RULE, collectionRuleSchema, wordCount } from "./collections-core";
import {
  CAMPAIGN_BGS,
  CAMPAIGN_GAPS,
  CAMPAIGN_PADS,
  CAMPAIGN_SECTION_TYPES,
  CAMPAIGN_SPACES,
  CAMPAIGN_THEME_KEYS,
  CAMPAIGN_THEMES,
  SITE_ICONS,
  type CampaignLayout,
  type CampaignSectionType,
  type CampaignState,
  type CampaignThemeColors,
  type CampaignThemeKey,
} from "./contract";
import type { SiteCheck } from "./types";

/**
 * Campaigns (Website › Campaigns, /offers/{slug}): the parts with no database, shared by the builder, the site API, the
 * Claude connector and the tests. A campaign is a list of sections plus a theme. It never holds a price: products show
 * their own price and sale (store-core.ts effectivePrice), so a page can never promise what checkout will not charge.
 */

// ---------- sections ----------

const text = (max: number) => z.string().max(max);
/** A link on the site (/products/laptops), a place on this page (#deals) or a full https:// address. */
const href = z
  .string()
  .trim()
  .max(300)
  .refine((v) => v === "" || (v.startsWith("/") && !v.startsWith("//")) || /^#[a-z0-9-]{1,40}$/.test(v) || /^https:\/\/[^\s]+$/.test(v), "A link starts with / (a page on this site), # (a place on this page) or https://");
const image = z.object({ fileId: z.number().int().positive(), alt: text(300) }).nullable();
const button = z.object({ label: text(40), href });
const cols = (max: number) => z.number().int().min(1).max(max);

export const layoutSchema = z.object({
  mt: z.enum(CAMPAIGN_SPACES),
  mb: z.enum(CAMPAIGN_SPACES),
  pad: z.enum(CAMPAIGN_PADS),
  width: z.enum(["container", "full"]),
  cols: z.object({ d: cols(6), t: cols(4), m: cols(3) }),
  gap: z.enum(CAMPAIGN_GAPS),
  bg: z.enum(CAMPAIGN_BGS),
  align: z.enum(["left", "center"]),
});

const base = {
  id: z.string().regex(/^[a-z0-9]{4,16}$/),
  hidden: z.boolean(),
  heading: text(140),
  subheading: text(300),
  layout: layoutSchema,
};

const productsRule = collectionRuleSchema;

export const sectionSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("hero"), tag: text(40), title: text(140), text: text(400), image, imageMobile: image, button, countdown: z.boolean(), snow: z.boolean() }),
  z.object({
    ...base,
    type: z.literal("products"),
    /** A collection's products, or picks + filters of its own. */
    source: z.enum(["collection", "rule"]),
    collection: text(90),
    /** Part numbers picked by hand, in order (resolved to products when the page is built). */
    pickMpns: z.array(z.string().trim().max(80)).max(48),
    rule: productsRule,
    display: z.enum(["grid", "carousel"]),
    /** A word on every card while the offer runs ("Gift idea"); never a price or a percentage. */
    badge: text(24),
    more: button,
  }),
  z.object({ ...base, type: z.literal("banners"), items: z.array(z.object({ image, imageMobile: image, href })).max(4) }),
  z.object({ ...base, type: z.literal("chips"), items: z.array(z.object({ label: text(60), href })).max(24) }),
  z.object({ ...base, type: z.literal("tiles"), kind: z.enum(["categories", "brands"]), slugs: z.array(z.string().max(90)).max(24) }),
  z.object({ ...base, type: z.literal("text"), md: text(20_000), image, imageSide: z.enum(["left", "right"]), button }),
  z.object({ ...base, type: z.literal("trust"), items: z.array(z.object({ icon: z.enum(SITE_ICONS), title: text(60), text: text(160) })).max(8) }),
  z.object({ ...base, type: z.literal("faq"), items: z.array(z.object({ q: text(300), a: text(2000) })).max(20) }),
  z.object({ ...base, type: z.literal("countdown"), label: text(80) }),
  z.object({ ...base, type: z.literal("cta"), text: text(300), button }),
]);

export type CampaignSection = z.infer<typeof sectionSchema>;
export type SectionOf<T extends CampaignSectionType> = Extract<CampaignSection, { type: T }>;

const hex = z.string().regex(/^#[0-9a-f]{6}$/i, "A colour is #RRGGBB");

/** Everything the builder edits. The draft and the live copy have this shape; Publish copies one to the other. */
export const contentSchema = z.object({
  /** The page heading (H1). */
  title: text(140),
  /** The answer-first paragraph under the heading: what the offer is, for whom, until when (what AI assistants quote). */
  summary: text(600),
  /** UTC ISO times, entered in Dubai time in the builder. */
  startsAt: z.string().datetime({ offset: true }).nullable(),
  endsAt: z.string().datetime({ offset: true }).nullable(),
  theme: z.object({ preset: z.enum(CAMPAIGN_THEME_KEYS), primary: hex.nullable(), accent: hex.nullable() }),
  sections: z.array(sectionSchema).max(40),
  seo: z.object({ title: text(70), description: text(170), image }),
  /** The strip on the home page while the offer runs (when an admin puts it there). */
  stripText: text(120),
});

export type CampaignContent = z.infer<typeof contentSchema>;

export const CAMPAIGN_SECTION_LABELS: Record<CampaignSectionType, { label: string; hint: string }> = {
  hero: { label: "Top banner", hint: "Banner picture or headline, button, countdown, snow" },
  products: { label: "Products", hint: "A collection, picks or filters, as a grid or a row" },
  banners: { label: "Banners", hint: "1 to 4 pictures, each with a link" },
  chips: { label: "Quick links", hint: "Small link buttons: searches, categories" },
  tiles: { label: "Category or brand tiles", hint: "Shop by category or brand" },
  text: { label: "Text", hint: "Paragraphs, with a picture beside them" },
  trust: { label: "Why buy here", hint: "Delivery, warranty, VAT invoice…" },
  faq: { label: "Questions", hint: "Questions and answers (also FAQ data for Google)" },
  countdown: { label: "Countdown", hint: "Time left to the real end (or start) of the offer" },
  cta: { label: "Call to action", hint: "A coloured band with one button" },
};

/** A new section id: short, lowercase, unique enough within one page. */
export const newSectionId = () => Math.random().toString(36).slice(2, 10).padEnd(6, "0");

export const LAYOUT_DEFAULT: CampaignLayout = { mt: "md", mb: "none", pad: "md", width: "container", cols: { d: 5, t: 3, m: 2 }, gap: "md", bg: "panel", align: "left" };

const layout = (p: Partial<CampaignLayout> = {}): CampaignLayout => ({ ...LAYOUT_DEFAULT, ...p, cols: { ...LAYOUT_DEFAULT.cols, ...p.cols } });

const SECTION_DEFAULTS: { [T in CampaignSectionType]: () => Omit<SectionOf<T>, "id" | "hidden"> } = {
  hero: () => ({ type: "hero", heading: "", subheading: "", layout: layout({ mt: "sm", pad: "none", bg: "none" }), tag: "", title: "", text: "", image: null, imageMobile: null, button: { label: "Shop the deals", href: "#deals" }, countdown: true, snow: true }),
  products: () => ({
    type: "products",
    heading: "Top deals",
    subheading: "",
    layout: layout(),
    source: "rule",
    collection: "",
    pickMpns: [],
    rule: { ...BLANK_RULE, limit: 10, sort: "newest" },
    display: "grid",
    badge: "",
    more: { label: "", href: "" },
  }),
  banners: () => ({ type: "banners", heading: "", subheading: "", layout: layout({ pad: "none", bg: "none", cols: { d: 2, t: 2, m: 1 } }), items: [{ image: null, imageMobile: null, href: "" }, { image: null, imageMobile: null, href: "" }] }),
  chips: () => ({ type: "chips", heading: "Popular right now", subheading: "", layout: layout(), items: [] }),
  tiles: () => ({ type: "tiles", heading: "Shop by category", subheading: "", layout: layout({ cols: { d: 6, t: 4, m: 3 } }), kind: "categories", slugs: [] }),
  text: () => ({ type: "text", heading: "", subheading: "", layout: layout(), md: "", image: null, imageSide: "right", button: { label: "", href: "" } }),
  trust: () => ({
    type: "trust",
    heading: "",
    subheading: "",
    layout: layout({ cols: { d: 4, t: 2, m: 2 } }),
    items: [
      { icon: "truck", title: "Delivery across the UAE", text: "In-stock products in 2–4 working days" },
      { icon: "shield-check", title: "UAE warranty", text: "Middle East stock with the maker's local warranty" },
      { icon: "receipt", title: "VAT invoice", text: "A tax invoice with every order, for your company books" },
      { icon: "headset", title: "Real people", text: "Chat, WhatsApp or call our Dubai team" },
    ],
  }),
  faq: () => ({ type: "faq", heading: "Questions about this offer", subheading: "", layout: layout(), items: [] }),
  countdown: () => ({ type: "countdown", heading: "", subheading: "", layout: layout({ bg: "primary", align: "center" }), label: "The offer ends in" }),
  cta: () => ({ type: "cta", heading: "Buying for a team?", subheading: "", layout: layout({ bg: "accent" }), text: "Send us the list and we reply with B2B pricing and a VAT invoice.", button: { label: "Get B2B pricing", href: "/quote" } }),
};

export function newSection<T extends CampaignSectionType>(type: T): SectionOf<T> {
  return { ...SECTION_DEFAULTS[type](), id: newSectionId(), hidden: false } as SectionOf<T>;
}

export const BLANK_CONTENT: CampaignContent = {
  title: "",
  summary: "",
  startsAt: null,
  endsAt: null,
  theme: { preset: "christmas", primary: null, accent: null },
  sections: [],
  seo: { title: "", description: "", image: null },
  stripText: "",
};

/** Stored content with anything missing filled in (a section type or field added after it was saved). */
export function normalizeContent(c: Partial<CampaignContent> | null | undefined): CampaignContent {
  const src = c ?? {};
  return {
    ...BLANK_CONTENT,
    ...src,
    theme: { ...BLANK_CONTENT.theme, ...src.theme },
    seo: { ...BLANK_CONTENT.seo, ...src.seo },
    sections: (src.sections ?? [])
      .filter((s) => (CAMPAIGN_SECTION_TYPES as readonly string[]).includes(s.type))
      .map((s) => {
        const d = SECTION_DEFAULTS[s.type]() as CampaignSection;
        const merged = { ...d, ...s, layout: { ...d.layout, ...s.layout, cols: { ...d.layout.cols, ...s.layout?.cols } } } as CampaignSection;
        return merged.type === "products" ? { ...merged, rule: { ...BLANK_RULE, ...merged.rule, pick: [] } } : merged;
      }),
  };
}

// ---------- states and dates ----------

/** Draft until published; then upcoming, live or ended by the dates (no dates = always live). */
export function campaignState(status: "draft" | "published" | "archived", startsAt: Date | string | null, endsAt: Date | string | null, now: Date = new Date()): CampaignState | "archived" {
  if (status === "archived") return "archived";
  if (status === "draft") return "draft";
  const t = now.getTime();
  if (startsAt && new Date(startsAt).getTime() > t) return "upcoming";
  if (endsAt && new Date(endsAt).getTime() <= t) return "ended";
  return "live";
}

/** "2026-12-24T20:00" in Dubai time (UTC+4, no daylight saving) as a UTC ISO time, for the builder's date fields. */
export function dubaiInputToIso(v: string): string | null {
  if (!v) return null;
  const d = new Date(`${v.length === 16 ? `${v}:00` : v}+04:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** The other way: a UTC ISO time as "YYYY-MM-DDTHH:mm" in Dubai, for <input type="datetime-local">. */
export function isoToDubaiInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 4 * 3600_000);
  return d.toISOString().slice(0, 16);
}

// ---------- colours ----------

function luminance(hexColor: string): number {
  const n = parseInt(hexColor.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** WCAG contrast ratio of two #RRGGBB colours (1 to 21). */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** White or near-black text, whichever reads better on `bg`. */
export const textOn = (bg: string) => (contrast(bg, "#ffffff") >= contrast(bg, "#111111") ? "#ffffff" : "#111111");

/** The theme's colours with the campaign's own main and second colour, when it set them. */
export function themeColors(theme: CampaignContent["theme"]): CampaignThemeColors {
  const c = { ...CAMPAIGN_THEMES[theme.preset as CampaignThemeKey].colors };
  if (theme.primary) Object.assign(c, { primary: theme.primary, onPrimary: textOn(theme.primary) });
  if (theme.accent) Object.assign(c, { accent: theme.accent, onAccent: textOn(theme.accent) });
  return c;
}

/** The colour pairs text is set in, with the WCAG AA minimum (4.5:1) each must reach. */
export function contrastProblems(c: CampaignThemeColors): string[] {
  const pairs: [string, string, string][] = [
    ["Text on the page", c.ink, c.bg],
    ["Text on panels", c.ink, c.panel],
    ["Text on the main colour", c.onPrimary, c.primary],
    ["Text on the second colour", c.onAccent, c.accent],
    ["Text on the top banner", c.heroInk, c.heroFrom],
  ];
  return pairs.filter(([, fg, bg]) => contrast(fg, bg) < 4.5).map(([what, fg, bg]) => `${what} is hard to read (${contrast(fg, bg).toFixed(1)}:1, needs 4.5:1)`);
}

// ---------- checks before publishing ----------

export interface CampaignQuality {
  name: string;
  slug: string;
  content: CampaignContent;
  /** Products each products section shows now, by section id. */
  productCounts: Record<string, number>;
}

/** The builder's check list. A "fail" stops Publish; a "warn" is shown but does not. */
export function campaignChecks(q: CampaignQuality): SiteCheck[] {
  const c = q.content;
  const out: SiteCheck[] = [];
  const add = (key: string, label: string, level: SiteCheck["level"], detail?: string) => out.push({ key, label, level, detail });
  const shown = c.sections.filter((s) => !s.hidden);

  add("title", "Page heading", c.title.trim() ? "ok" : "fail", c.title.trim() ? `${c.title.trim().length} characters` : "Write the heading (H1)");
  const words = wordCount(c.summary);
  add("summary", "Short answer", words >= 25 && words <= 70 ? "ok" : words ? "warn" : "fail", words ? `${words} words (aim for 30–60: what, for whom, until when)` : "Missing: what AI assistants and Google quote");
  const seoTitle = (c.seo.title || c.title).trim();
  add("seo-title", "Search title", seoTitle.length && seoTitle.length <= 60 ? "ok" : "warn", `${seoTitle.length} characters (60 or fewer)`);
  const d = (c.seo.description || c.summary).trim().length;
  add("seo-desc", "Search description", d >= 110 && d <= 160 ? "ok" : "warn", c.seo.description ? `${d} characters (110–160)` : `Empty: the short answer is used (${d} characters)`);
  add("sections", "Sections", shown.length ? "ok" : "fail", shown.length ? `${shown.length} shown${c.sections.length > shown.length ? `, ${c.sections.length - shown.length} hidden` : ""}` : "Add at least one section");

  if (c.startsAt && c.endsAt && new Date(c.endsAt) <= new Date(c.startsAt)) add("dates", "Dates", "fail", "The end is before the start");
  else add("dates", "Dates", c.endsAt ? "ok" : "warn", c.endsAt ? "Start and end set" : "No end date: the page stays live and has no countdown");

  for (const s of shown) {
    if (s.type === "products") {
      const n = q.productCounts[s.id] ?? 0;
      if (!n) add(`p-${s.id}`, `Products: ${s.heading || "untitled"}`, "warn", s.source === "collection" && !s.collection ? "Choose a collection" : "No published product matches");
    }
    if (s.type === "banners") {
      const empty = s.items.filter((b) => !b.image).length;
      if (empty) add(`b-${s.id}`, `Banners: ${s.heading || "untitled"}`, "warn", `${empty} without a picture: shown as a placeholder in the preview only`);
    }
    const missingAlt = [
      ...(s.type === "hero" ? [s.image, s.imageMobile] : []),
      ...(s.type === "banners" ? s.items.flatMap((b) => [b.image, b.imageMobile]) : []),
      ...(s.type === "text" ? [s.image] : []),
    ].filter((img) => img && !img.alt.trim()).length;
    if (missingAlt) add(`alt-${s.id}`, "Picture descriptions", "warn", `${missingAlt} picture${missingAlt > 1 ? "s" : ""} without a description (alt text): write the words on the banner`);
  }

  const problems = contrastProblems(themeColors(c.theme));
  add("contrast", "Colours", problems.length ? "fail" : "ok", problems.length ? problems.join("; ") : "Every text colour is easy to read");
  return out;
}

export const campaignBlocking = (checks: SiteCheck[]) => checks.filter((c) => c.level === "fail");

// ---------- a page with every section (the builder's "Full page" start, and the Christmas page) ----------

/** Every section type once, in a sensible order, with Christmas & New Year words ready to edit. */
export function fullTemplate(opts: { startsAt?: string | null; endsAt?: string | null; categories?: string[]; brands?: string[] } = {}): CampaignContent {
  const s = <T extends CampaignSectionType>(type: T, p: Partial<SectionOf<T>>): SectionOf<T> => ({ ...newSection(type), ...p }) as SectionOf<T>;
  const cats = opts.categories ?? [];
  return {
    ...BLANK_CONTENT,
    title: "Christmas & New Year Tech Deals in the UAE",
    summary:
      "Christmas and New Year offers on business laptops, desktops, monitors and accessories from Zeronix Tech in Dubai. Every deal is UAE stock with local warranty and a VAT invoice, delivered across the UAE. Prices shown are live and the offers end on the date below.",
    startsAt: opts.startsAt ?? null,
    endsAt: opts.endsAt ?? null,
    theme: { preset: "christmas", primary: null, accent: null },
    seo: { title: "", description: "Christmas & New Year deals on laptops, desktops, monitors and accessories in Dubai: UAE stock, local warranty, VAT invoice and delivery across the UAE.", image: null },
    stripText: "Christmas & New Year deals are on: laptops, monitors and more",
    sections: [
      s("hero", { tag: "Christmas & New Year", title: "Season's best tech deals", text: "Gifts for the team, upgrades for the office: laptops, monitors and accessories with UAE warranty and a VAT invoice.", button: { label: "Shop the deals", href: "#deals" }, countdown: true, snow: true }),
      s("trust", {}),
      s("countdown", { label: "The Christmas & New Year deals end in" }),
      s("products", { heading: "Top Christmas deals", subheading: "Live prices, UAE stock", rule: { ...BLANK_RULE, categories: cats.slice(0, 1), limit: 10, sort: "newest" }, badge: "Christmas deal", display: "grid" }),
      s("banners", { heading: "", items: [{ image: null, imageMobile: null, href: "/products/laptops" }, { image: null, imageMobile: null, href: "/products/monitors" }] }),
      s("tiles", { heading: "Shop by category", kind: "categories", slugs: cats.slice(0, 6) }),
      s("products", { heading: "Gift ideas under AED 1,000", subheading: "Accessories and small upgrades people actually use", rule: { ...BLANK_RULE, priceMax: 1000, limit: 10, sort: "price_desc" }, badge: "Gift idea", display: "carousel", layout: layout({ cols: { d: 5, t: 3, m: 2 } }) }),
      s("banners", { heading: "", layout: layout({ pad: "none", bg: "none", cols: { d: 1, t: 1, m: 1 } }), items: [{ image: null, imageMobile: null, href: "/quote" }] }),
      s("products", { heading: "Start the New Year with a faster office", subheading: "Business laptops and desktops for 2027", rule: { ...BLANK_RULE, categories: cats.slice(1, 3), limit: 10, sort: "price_asc" }, badge: "New Year deal", display: "grid" }),
      s("tiles", { heading: "Shop by brand", kind: "brands", slugs: (opts.brands ?? []).slice(0, 8), layout: layout({ cols: { d: 6, t: 4, m: 3 } }) }),
      s("chips", {
        heading: "Popular this season",
        items: [
          { label: "Business laptops", href: "/products/laptops" },
          { label: "Monitors", href: "/products/monitors" },
          { label: "Gaming PCs", href: "/gaming" },
          { label: "AI-ready laptops", href: "/collections" },
          { label: "Bulk order for a team", href: "/quote" },
        ],
      }),
      s("text", {
        heading: "Buying tech as a gift or for the new year",
        md: "Pick by how it will be used, not by the box. A laptop for the office needs a good keyboard, 16 GB of memory and a warranty you can use in the UAE; a gift for a gamer needs the right graphics card more than anything else.\n\nEvery product on this page is UAE stock with the maker's local warranty, and every order comes with a VAT invoice. Buying for a team? Send the list and we reply with B2B pricing, usually within one working day.",
        button: { label: "Ask for B2B pricing", href: "/quote" },
      }),
      s("faq", {
        items: [
          { q: "When do the Christmas & New Year deals end?", a: "On the date shown in the countdown at the top of this page. After that the products go back to their normal prices." },
          { q: "How fast is delivery?", a: "In-stock products are delivered across the UAE in 2–4 working days. The delivery charge depends on the emirate." },
          { q: "Do the deals come with a VAT invoice and warranty?", a: "Yes. Every order has a UAE VAT invoice, and products are Middle East stock with the maker's local warranty." },
          { q: "Can my company order in bulk?", a: "Yes. Send the list or the number of people and we reply with B2B pricing and delivery dates." },
        ],
      }),
      s("cta", { heading: "Buying for a team this season?", text: "Send the list and we reply with B2B pricing, stock and delivery dates, usually within one working day.", button: { label: "Get B2B pricing", href: "/quote" } }),
    ],
  };
}
