import type { SiteBrand } from "./contract";
import { SITE_URL } from "./defaults";
import { LEGAL_NAME, SUPPORT_EMAIL, TRADE_LICENCE, VAT_TRN } from "./company";

/**
 * Search and AI-assistant settings shared by robots.txt, llms.txt, the layout and IndexNow (website/SEO-PLAN.md).
 */

/** What the layout's title template adds after a page title (" · Zeronix Tech"). */
const TITLE_SUFFIX = 3 + "Zeronix Tech".length;

/**
 * A search title that fits Google's ~60 characters: the layout adds " · Zeronix Tech" when there is room, and leaves it
 * off when there is not (Google shows the site name above the result anyway). SEO, 2026-12-06: 51 titles ran past 60.
 */
export const fitTitle = (title: string): string | { absolute: string } => (title.length + TITLE_SUFFIX > 60 ? { absolute: title } : title);

/**
 * "Page 2: …" in front of a list's description, kept within 160 characters at a whole word, so numbered pages never
 * share page 1's description (the 2026-12-09 site check found 21 such pairs).
 */
export function pagedDescription(description: string, page: number): string {
  const text = `Page ${page}: ${description}`;
  return text.length <= 160 ? text : `${text.slice(0, 159).replace(/[\s,;:.-]+\S*$/, "")}…`;
}

/** The company's profiles from Website › Settings (schema.org sameAs). */
export const profileLinks = (brand: SiteBrand) => (brand.profiles ?? "").split(/\s+/).filter((u) => /^https:\/\/\S+$/.test(u));

/**
 * Crawlers named one by one in robots.txt, so the policy for each is deliberate (a crawler that finds its own group
 * ignores the `*` group, so every group repeats the same rules). Search bots decide whether an assistant can cite us,
 * training bots whether a model learns the brand, user agents fetch a page someone asked about.
 */
export const AI_CRAWLERS = {
  search: ["Googlebot", "Bingbot", "OAI-SearchBot", "Claude-SearchBot", "PerplexityBot", "Applebot", "DuckAssistBot", "YandexBot"],
  training: ["GPTBot", "ClaudeBot", "anthropic-ai", "Google-Extended", "GoogleOther", "Applebot-Extended", "meta-externalagent", "FacebookBot", "Amazonbot", "Bytespider", "CCBot", "cohere-ai", "Diffbot"],
  user: ["ChatGPT-User", "Claude-User", "Perplexity-User", "MistralAI-User", "Meta-ExternalFetcher"],
};

/**
 * Pages with no value in search: carts, accounts, internal search results, the hidden style guide, Markdown copies
 * (agents reach those by Accept header or .md). Also the pre-filled quote form and the filter views of /wholesale and
 * /guides: every one has the plain page as its canonical, yet the 2026-12-09 site check spent 250 of its 600 pages on
 * them (one /quote?product=… per product), crawl time Google would rather spend on products. The plain pages stay open.
 */
export const PRIVATE_PATHS = ["/api/", "/cart", "/checkout", "/account", "/review/", "/search", "/brand$", "/md/", "/quote?", "/wholesale?", "/guides?industry="];

const DAYS: Record<string, string> = { Mo: "Mon", Tu: "Tue", We: "Wed", Th: "Thu", Fr: "Fri", Sa: "Sat", Su: "Sun" };

/** "Mo-Sa 09:00-19:00" (schema.org form, as entered in Settings) → "Mon–Sat 09:00–19:00" for people. */
export const readableHours = (hours: string) => hours.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su)\b/g, (d) => DAYS[d]).replace(/(\w)-(\w)/g, "$1–$2");

/**
 * The office address from Settings ("Office 19, Khurram Building, Al Fahidi, Bur Dubai, Dubai, United Arab Emirates") as
 * a schema.org PostalAddress: the city and country at the end are split off, the rest is the street address.
 */
export function postalAddress(address: string) {
  if (!address) return undefined;
  const street = address
    .replace(/,\s*(United Arab Emirates|UAE)\s*$/i, "")
    .replace(/(^|,)\s*Dubai\s*$/i, "")
    .trim();
  return { "@type": "PostalAddress", streetAddress: street || address, addressLocality: "Dubai", addressRegion: "Dubai", addressCountry: "AE" };
}

/**
 * Organization + WebSite structured data for every page: who runs the site and how to search it. Once Settings has the
 * opening hours or the Google Maps link (a real office people can visit), the organisation is also a ComputerStore, the
 * local-business type Google Maps and AI assistants match to "computer shop in Dubai" (claude-seo seo-local).
 */
export function siteJsonLd(brand: SiteBrand) {
  const sameAs = profileLinks(brand);
  const local = Boolean(brand.hours || brand.mapUrl);
  const org = {
    "@type": local ? ["Organization", "OnlineStore", "ComputerStore"] : ["Organization", "OnlineStore"],
    "@id": `${SITE_URL}/#organization`,
    name: brand.name,
    url: SITE_URL,
    logo: `${SITE_URL}/icon-512.png`,
    image: `${SITE_URL}/opengraph-image`,
    description: `${brand.tagline} ${brand.subline}`.trim(),
    slogan: brand.tagline,
    email: brand.email || undefined,
    telephone: brand.phone || undefined,
    legalName: LEGAL_NAME,
    vatID: VAT_TRN,
    identifier: { "@type": "PropertyValue", propertyID: `Trade licence (${TRADE_LICENCE.authority})`, value: TRADE_LICENCE.number },
    address: postalAddress(brand.address),
    areaServed: { "@type": "Country", name: "United Arab Emirates" },
    currenciesAccepted: "AED",
    contactPoint: [
      ...(brand.phone || brand.email ? [{ "@type": "ContactPoint", contactType: "sales", telephone: brand.phone || undefined, email: brand.email || undefined, areaServed: "AE", availableLanguage: ["English"] }] : []),
      { "@type": "ContactPoint", contactType: "customer support", telephone: brand.phone || undefined, email: SUPPORT_EMAIL, areaServed: "AE", availableLanguage: ["English"] },
    ],
    sameAs: sameAs.length ? sameAs : undefined,
    openingHours: brand.hours ? brand.hours.split(/\s*[,;]\s*/).filter(Boolean) : undefined,
    hasMap: brand.mapUrl || undefined,
    priceRange: local ? "AED" : undefined,
  };
  const site = {
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: brand.name,
    url: SITE_URL,
    inLanguage: "en-AE",
    publisher: { "@id": `${SITE_URL}/#organization` },
    potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/search?q={search_term_string}` }, "query-input": "required name=search_term_string" },
  };
  return { "@context": "https://schema.org", "@graph": [org, site] };
}

/** "/compare/a-vs-b" for any order of the same products: the slugs sorted, so A vs B and B vs A share one canonical. */
export const canonicalPair = (slugs: string[]): string => `/compare/${[...slugs].sort().join("-vs-")}`;
