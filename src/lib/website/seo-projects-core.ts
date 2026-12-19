import { hostOf, isOurs, MARKET_CODES } from "./dataforseo-core";

/**
 * The SEO app's projects, the parts with no database (tests/seo-projects.test.ts): one project is one website. The
 * project is in every address (/seo/zeronixtech.com/rankings), so two open tabs never mix two websites.
 */

/** "https://www.Zeronix.ae/contact" → "zeronix.ae"; null when it is not a public website address. */
export function cleanDomain(input: string): string | null {
  const host = hostOf(input.trim());
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]*[a-z0-9]$/.test(host) && host.length <= 100 && !/\.(local|internal|localhost|test)$/.test(host) ? host : null;
}

/** Whether an address belongs to the project's own site: the domain itself, with or without www. Subdomains are other sites. */
export const isOwnHost = (url: string, domain: string) => hostOf(url) === domain;

/** "sc-domain:zeronix.ae" → "zeronix.ae", "https://www.zeronix.ae/" → "zeronix.ae". */
export const propertyHost = (property: string) => hostOf(property.replace(/^sc-domain:/i, ""));

/** Can this Search Console property hold the project's pages? A domain property covers its subdomains, a URL property only its own host. */
export function propertyFits(property: string, domain: string): boolean {
  const host = propertyHost(property);
  return host === domain || (/^sc-domain:/i.test(property) && domain.endsWith(`.${host}`));
}

/** The property to suggest for a domain: its domain property first, then a URL property of the same host. */
export function suggestProperty(properties: string[], domain: string): string {
  const fit = properties.filter((p) => propertyFits(p, domain));
  return fit.find((p) => p.toLowerCase() === `sc-domain:${domain}`) ?? fit.find((p) => propertyHost(p) === domain) ?? fit[0] ?? "";
}

/** One word or phrase per line or comma, trimmed and without duplicates. */
export function parsePhrases(text: string, max = 100): string[] {
  const seen = new Set<string>();
  return text
    .split(/[\n,]+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()))
    .slice(0, max);
}

/** DataForSEO refuses a filter over 1,000 characters. */
export const MAX_TERMS_LENGTH = 900;

/**
 * Whether another site's search is about what this project sells. The shop without its own words uses the built-in list
 * (isOurs); another site without words takes everything.
 */
export function fitsProject(p: { store: boolean; terms: string[] }, keyword: string): boolean {
  if (!p.terms.length) return p.store ? isOurs(keyword) : true;
  const k = ` ${keyword.toLowerCase()} `;
  return p.terms.some((t) => k.includes(t.toLowerCase()));
}

/** A page of the SEO app for one project: seoPath("zeronix.ae", "rankings", { view: "sites" }). Empty values are left out. */
export function seoPath(domain: string, page = "", params: Record<string, string | undefined> = {}): string {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])));
  return `/seo/${domain}${page ? `/${page}` : ""}${q.size ? `?${q}` : ""}`;
}

/** The project in an address of the SEO app; null on /seo and its own settings. */
export function siteInPath(pathname: string): string | null {
  const site = /^\/seo\/([^/?#]+)/.exec(pathname)?.[1] ?? "";
  return site.includes(".") ? site : null;
}

export const isMarket = (code: string) => (MARKET_CODES as string[]).includes(code);
