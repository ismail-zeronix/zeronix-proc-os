import { type NextRequest } from "next/server";
import { loadAccess } from "@/lib/auth/session";
import { csvText } from "@/lib/export";
import { linkAnchors, linkedPages, linkingSites, listLinks, LINK_FILTERS, type LinkQuery } from "@/lib/website/backlinks";
import { hostOf } from "@/lib/website/dataforseo-core";
import { lookupById, type LinksLookup } from "@/lib/website/seo-lookup";
import { isQuestion, type KeywordInfo, type KeywordLookup, type SiteLookup } from "@/lib/website/seo-lookup-core";
import { projectByDomain } from "@/lib/website/seo-projects";
import { dubaiDay } from "@/lib/website/traffic";

const ALL = { limit: 50_000, offset: 0 };
const follow = (v: boolean | null) => (v === null ? "" : v ? "dofollow" : "nofollow");

type Table = { name: string; rows: unknown[][] } | null;

/** The Backlinks lists, as filtered on the page. */
async function linksTable(site: string, view: string, q: LinkQuery): Promise<Table> {
  const p = await projectByDomain(site);
  if (!p) return null;
  const name = `${p.domain}-${view}`;
  if (view === "sites") return { name, rows: [["Site", "Strength (0-100)", "Spam (0-100)", "Links", "Dofollow", "Our pages", "Country", "First seen"], ...(await linkingSites(p, q, ALL)).rows.map((r) => [r.domain, r.rank, r.spam, r.links, r.dofollow, r.pages, r.country, r.firstSeen])] };
  if (view === "anchors") return { name, rows: [["Text", "Sites", "Links", "Dofollow", "Likely spam"], ...(await linkAnchors(p, q, ALL)).rows.map((r) => [r.shown || "(no text)", r.sites, r.links, r.dofollow, r.spam])] };
  if (view === "pages") return { name, rows: [["Our page", "Sites", "Links", "Dofollow", "Broken"], ...(await linkedPages(p, q, ALL)).rows.map((r) => [r.path, r.sites, r.links, r.dofollow, r.broken ? "yes" : ""])] };
  if (view !== "links" && view !== "changes") return null;
  return {
    name,
    rows: [
      ["Linking page", "Title", "Site", "Strength (0-100)", "Spam (0-100)", "Links to", "Text", "Type", "Follow", "Rel", "Country", "First seen", "Last seen", "Lost on", "Our page broken", "Found by"],
      ...(await listLinks(p, q, ALL)).rows.map((r) => [r.urlFrom, r.title, r.domainFrom, r.domainRank, r.spam, r.urlTo, r.anchor, r.type, follow(r.dofollow), r.rel, r.country, r.firstSeen, r.lastSeen, r.lostOn, r.broken ? "yes" : "", r.sources.join(" ")]),
    ],
  };
}

/** One list of a saved lookup. */
async function lookupTable(id: number, view: string): Promise<Table> {
  const l = await lookupById(id);
  if (!l) return null;
  const name = `${l.target}-${view}`;
  const head = ["Search", "Searches a month", "Difficulty (0-100)", "CPC USD", "Ads competition (0-100)", "Intent", "Sites linking to page one"];
  const cells = (k: KeywordInfo) => [k.keyword, k.volume, k.difficulty, k.cpcUsd === null ? null : Number(k.cpcUsd.toFixed(2)), k.competition, k.intent, k.linksNeeded];
  if (l.kind === "keyword" || l.kind === "bing") {
    const d = l.data as KeywordLookup;
    const all = [...d.matching, ...d.related];
    const rows = view === "related" ? d.related : view === "questions" ? all.filter((k) => isQuestion(k.keyword)) : d.matching;
    return { name: `${l.target}-${l.market}-${view}`, rows: [head, ...[...(d.seed && view === "matching" ? [d.seed] : []), ...rows].map(cells)] };
  }
  if (l.kind === "links") {
    const d = l.data as LinksLookup;
    if (view === "sites") return { name, rows: [["Site", "Strength (0-100)", "Spam (0-100)", "Links"], ...d.sites.map((s) => [s.domain, s.rank, s.spamScore, s.backlinks])] };
    return { name, rows: [["Linking page", "Title", "Site", "Strength (0-100)", "Spam (0-100)", "Links to", "Text", "Follow", "First seen"], ...d.links.map((r) => [r.urlFrom, r.title, hostOf(r.domainFrom), r.domainRank, r.spam, r.urlTo, r.anchor, follow(r.dofollow), r.firstSeen])] };
  }
  const d = l.data as SiteLookup;
  if (view === "pages") return { name, rows: [["Page", "Visits a month", "Searches", "On page one"], ...d.pages.map((p) => [p.url, p.visits, p.keywords, p.top10])] };
  return { name: `${l.target}-${l.market}-keywords`, rows: [[...head, "Position", "Visits a month", "Page"], ...d.keywords.map((k) => [...cells(k), k.position, k.visits, k.url])] };
}

/**
 * The lists of SEO › Backlinks, Look up a site and Keyword research as .csv, through the background download queue
 * (ExportButton, lib/export-urls.ts). `lookup` is a saved lookup's number; otherwise `site` and the page's own filters.
 */
export async function GET(req: NextRequest) {
  const access = await loadAccess();
  if (!access?.apps.includes("seo")) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const one = (k: string) => sp.get(k) ?? undefined;
  const view = one("view") ?? "links";
  const lookup = Number(one("lookup"));
  const table =
    Number.isInteger(lookup) && lookup > 0
      ? await lookupTable(lookup, view)
      : await linksTable(one("site") ?? "", view, {
          q: one("q"),
          filter: LINK_FILTERS.find((f) => f === sp.get("f")),
          from: one("from"),
          to: one("to"),
          anchor: one("anchor"),
          newest: sp.get("sort") === "new",
          state: view === "changes" ? (["new", "lost"] as const).find((s) => s === sp.get("show")) ?? "changes" : "live",
        });
  if (!table) return Response.json({ error: "Nothing to export" }, { status: 404 });
  const file = `${table.name}-${dubaiDay()}.csv`.replace(/[^\w.-]+/g, "-");
  return new Response(csvText(table.rows), {
    headers: { "Cache-Control": "no-store", "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file}"`, "X-Content-Type-Options": "nosniff" },
  });
}
