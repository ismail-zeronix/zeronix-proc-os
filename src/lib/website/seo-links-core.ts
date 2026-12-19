import { createHash } from "node:crypto";
import { hostOf, taskResult, type DfsResponse } from "./dataforseo-core";
import { parseCsv } from "./keyword-csv";

/**
 * SEO › Backlinks, the parts with no database (tests/seo-links.test.ts): what is asked from DataForSEO and how its
 * answers are read, and reading an Ahrefs or Search Console links export.
 * Docs: docs.dataforseo.com/v3 (backlinks/backlinks/live, backlinks/summary/live, backlinks/history/live).
 */

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const rec = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v.map(rec) : []);

/** Over this spam score (0-100) a link is more likely bought or automatic than real. */
export const SPAM_FROM = 40;
/** Links per call (DataForSEO's limit), and how many calls one read makes at most: 5,000 links. */
export const LINKS_PER_CALL = 1000;
export const MAX_LINK_CALLS = 5;
/** The newest lost links read each time. */
export const LOST_LINKS = 300;

export type LinkSource = "dataforseo" | "ahrefs" | "gsc" | "bing";

/** One link to us, as read from DataForSEO or a file. */
export interface LinkRow {
  fromKey: string;
  key: string;
  domainFrom: string;
  urlFrom: string;
  urlTo: string;
  pathTo: string;
  title: string;
  country: string;
  anchor: string;
  type: string;
  dofollow: boolean | null;
  rel: string;
  domainRank: number | null;
  spam: number | null;
  broken: boolean;
  firstSeen: string | null;
  lastSeen: string | null;
  lostOn: string | null;
}

// ---------- one link ----------

/** The same page written in different ways reads the same: no protocol, www, #part or closing slash. */
const plainUrl = (url: string) =>
  url
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/#.*$/, "")
    .replace(/^[^/?]+/, (host) => host.toLowerCase())
    .replace(/\/+$/, "");
const md5 = (s: string) => createHash("md5").update(s).digest("hex");

/** Fingerprints of the linking page and of the link, so one link from two sources is one row. */
export function linkKeys(urlFrom: string, urlTo: string): { fromKey: string; key: string } {
  const from = plainUrl(urlFrom);
  return { fromKey: md5(from), key: md5(`${from}\n${urlTo ? plainUrl(urlTo) : ""}`) };
}

/** Our page a link goes to: "/contact", or "blog.zeronix.ae/x" when it is on a subdomain. "" when not known. */
export function pathTo(url: string, domain: string): string {
  if (!url) return "";
  try {
    const u = new URL(url.includes("://") ? url : `https://${url}`);
    const path = (u.pathname.replace(/\/+$/, "") || "/") + u.search;
    const host = hostOf(u.hostname);
    return (host === domain ? path : `${host}${path === "/" ? "" : path}`).slice(0, 500);
  } catch {
    return "";
  }
}

/** Does this address belong to the website, subdomains included? */
export const onSite = (url: string, domain: string) => {
  const h = hostOf(url);
  return h === domain || h.endsWith(`.${domain}`);
};

/** "2023-04-11 16:16:52 +00:00", "2023-04-11T…" or "2023-04-11" → "2023-04-11". */
const dayOf = (v: unknown): string | null => /^\d{4}-\d{2}-\d{2}/.exec(str(v).trim())?.[0] ?? null;

/** The parts of a link that depend on our own rules, from the raw fields. */
function linkRow(domain: string, r: Omit<LinkRow, "fromKey" | "key" | "domainFrom" | "pathTo">): LinkRow {
  return {
    ...r,
    ...linkKeys(r.urlFrom, r.urlTo),
    domainFrom: hostOf(r.urlFrom),
    pathTo: pathTo(r.urlTo, domain),
    urlFrom: r.urlFrom.slice(0, 1000),
    urlTo: r.urlTo.slice(0, 1000),
    title: r.title.replace(/\s+/g, " ").trim().slice(0, 300),
    anchor: r.anchor.replace(/\s+/g, " ").trim().slice(0, 300),
    rel: r.rel.slice(0, 100),
    country: r.country.slice(0, 2),
  };
}

/** One row per link: a page with the same link twice keeps the one that counts (dofollow, with text). */
export function uniqueLinks(rows: LinkRow[]): LinkRow[] {
  const worth = (r: LinkRow) => (r.lostOn ? 0 : 4) + (r.dofollow ? 2 : 0) + (r.anchor ? 1 : 0);
  const out = new Map<string, LinkRow>();
  for (const r of rows) {
    const had = out.get(r.key);
    if (!had || worth(r) > worth(had)) out.set(r.key, r);
  }
  return [...out.values()];
}

// ---------- DataForSEO ----------

/** What counts as a link to us, the same in every question so the numbers agree. */
const target = (domain: string) => ({ target: domain, include_subdomains: true, exclude_internal_backlinks: true, rank_scale: "one_hundred" });

/** The links to a website, strongest linking sites first. `after` is the token of the answer before it. */
export const linksBody = (domain: string, status: "live" | "lost", limit = LINKS_PER_CALL, after = "") => [
  { ...target(domain), mode: "as_is", backlinks_status_type: status, limit, order_by: status === "lost" ? ["last_seen,desc"] : ["domain_from_rank,desc"], ...(after ? { search_after_token: after } : {}) },
];
/** Another site's links, the best one of each linking site. */
export const bestLinksBody = (domain: string, limit: number) => [{ ...target(domain), mode: "one_per_domain", backlinks_status_type: "live", limit, order_by: ["domain_from_rank,desc"] }];

/** backlinks/live: the links of one answer, how many there are in all, and the token for the next ones. */
export function parseLinks(res: DfsResponse, domain: string): { total: number; read: number; next: string; rows: LinkRow[] } {
  const r = rec(taskResult(res)[0]);
  const items = list(r.items);
  const rows = items.flatMap((x) => {
    const urlFrom = str(x.url_from);
    if (!urlFrom) return [];
    const lost = x.is_lost === true;
    return [
      linkRow(domain, {
        urlFrom,
        urlTo: str(x.url_to),
        title: str(x.page_from_title),
        // "WW" is DataForSEO's "worldwide"
        country: str(x.domain_from_country).toUpperCase().replace("WW", ""),
        anchor: str(x.anchor) || str(x.alt),
        type: str(x.item_type),
        dofollow: typeof x.dofollow === "boolean" ? x.dofollow : null,
        rel: (Array.isArray(x.attributes) ? x.attributes : []).filter((a) => a === "nofollow" || a === "sponsored" || a === "ugc").join(" "),
        domainRank: num(x.domain_from_rank),
        spam: num(x.backlink_spam_score),
        broken: x.is_broken === true,
        firstSeen: dayOf(x.first_seen),
        lastSeen: dayOf(x.last_seen),
        lostOn: lost ? dayOf(x.last_seen) : null,
      }),
    ];
  });
  return { total: num(r.total_count) ?? rows.length, read: items.length, next: str(r.search_after_token), rows };
}

export interface LinkMonth {
  /** "2026-11" */
  month: string;
  links: number;
  sites: number;
  fresh: number;
  lost: number;
}

/** The last 12 months. */
export const historyBody = (domain: string, today: string) => [{ target: domain, rank_scale: "one_hundred", date_from: `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`, date_to: today }];

/** history/live: links and linking sites month by month, oldest first. */
export function parseHistory(res: DfsResponse): LinkMonth[] {
  const months = new Map<string, LinkMonth>();
  for (const x of list(rec(taskResult(res)[0]).items)) {
    const month = dayOf(x.date)?.slice(0, 7);
    if (month) months.set(month, { month, links: num(x.backlinks) ?? 0, sites: num(x.referring_main_domains) ?? num(x.referring_domains) ?? 0, fresh: num(x.new_backlinks) ?? 0, lost: num(x.lost_backlinks) ?? 0 });
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-12);
}

// ---------- a file from Ahrefs or Search Console ----------

/** Ahrefs writes UTF-16 with tabs, everybody else UTF-8 with commas. */
export function decodeText(data: ArrayBuffer): string {
  const b = new Uint8Array(data);
  const utf16 = b[0] === 0xff && b[1] === 0xfe ? "utf-16le" : b[0] === 0xfe && b[1] === 0xff ? "utf-16be" : b.length > 3 && b[1] === 0 && b[3] === 0 ? "utf-16le" : "";
  return new TextDecoder(utf16 || "utf-8").decode(data).replace(/^\uFEFF/, "");
}

export interface LinkFile {
  source: "ahrefs" | "gsc" | "bing";
  rows: LinkRow[];
  /** Links to another website, or without an address. */
  skipped: number;
}

/** Bing Webmaster Tools' links: the linking page, its words and our page; Bing does not say whether a link is dofollow. */
export function linksFromBing(found: { url: string; anchor: string; to: string }[], domain: string): LinkFile {
  const good = found.filter((l) => /^https?:\/\//i.test(l.url) && !onSite(l.url, domain) && onSite(l.to, domain));
  const rows = good.map((l) => linkRow(domain, { urlFrom: l.url, urlTo: l.to, title: "", country: "", anchor: l.anchor, type: "", dofollow: null, rel: "", domainRank: null, spam: null, broken: false, firstSeen: null, lastSeen: null, lostOn: null }));
  return { source: "bing", rows: uniqueLinks(rows), skipped: found.length - good.length };
}

/**
 * The links in an Ahrefs "Backlinks" export or a Search Console "Latest links" / "More sample links" export, found by
 * their column names; null when the file is something else.
 */
export function linksFromCsv(text: string, domain: string): LinkFile | null {
  const all = parseCsv(text);
  const name = (c: string) => c.trim().toLowerCase();
  const headAt = all.slice(0, 10).findIndex((r) => r.some((c) => ["referring page url", "linking page", "source url"].includes(name(c))));
  if (headAt < 0) return null;
  const head = all[headAt].map(name);
  const col = (...names: string[]) => names.map((n) => head.indexOf(n)).find((i) => i >= 0) ?? -1;
  const google = col("linking page") >= 0;
  const at = {
    from: col("referring page url", "source url", "linking page"),
    to: col("target url", "link url"),
    title: col("referring page title"),
    anchor: col("anchor", "link anchor"),
    type: col("type"),
    nofollow: col("nofollow"),
    ugc: col("ugc"),
    sponsored: col("sponsored"),
    rating: col("domain rating", "dr"),
    first: col("first seen"),
    last: col("last seen", "last crawled", "last checked"),
    lost: col("lost"),
  };
  if (!google && at.to < 0) return null;
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  const yes = (v: string) => /^(true|yes|1)$/i.test(v);
  const rows: LinkRow[] = [];
  let skipped = 0;
  for (const r of all.slice(headAt + 1)) {
    const urlFrom = get(r, at.from);
    const urlTo = get(r, at.to);
    // a link from our own pages is not a backlink, and one to another website is in the wrong project
    if (!/^https?:\/\//i.test(urlFrom) || onSite(urlFrom, domain) || (urlTo && !onSite(urlTo, domain)) || (!google && !urlTo)) {
      skipped++;
      continue;
    }
    const type = get(r, at.type).toLowerCase();
    const rel = [yes(get(r, at.nofollow)) ? "nofollow" : "", yes(get(r, at.sponsored)) ? "sponsored" : "", yes(get(r, at.ugc)) ? "ugc" : ""].filter(Boolean).join(" ");
    const rating = get(r, at.rating);
    rows.push(
      linkRow(domain, {
        urlFrom,
        urlTo,
        title: get(r, at.title),
        country: "",
        anchor: get(r, at.anchor),
        type: google ? "" : /image/.test(type) ? "image" : /redirect/.test(type) ? "redirect" : /canonical/.test(type) ? "canonical" : "anchor",
        dofollow: google || at.nofollow < 0 ? null : !rel,
        rel,
        domainRank: rating && Number.isFinite(Number(rating)) ? Math.round(Number(rating)) : null,
        spam: null,
        broken: false,
        firstSeen: dayOf(get(r, at.first)),
        lastSeen: dayOf(get(r, at.last)),
        lostOn: dayOf(get(r, at.lost)),
      }),
    );
  }
  return { source: google ? "gsc" : "ahrefs", rows: uniqueLinks(rows), skipped };
}
