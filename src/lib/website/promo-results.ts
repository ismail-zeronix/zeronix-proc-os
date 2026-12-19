import "server-only";
import { sql } from "drizzle-orm";
import { siteDb } from "@/db/site";
import { storeHost } from "./seo-projects";

/**
 * Results of an offer page or a collection (Website › Campaigns / Collections › Results), from the site's own tracker
 * (site_events: page views, promo_view / promo_click from the data-promo marks, add_to_cart), the orders that came
 * through it (site_orders.attribution, the visit's last touch) and Google Search Console (site_search_daily).
 */

export type PromoKind = "campaign" | "collection";

export interface PromoResults {
  pageViews: number;
  visitors: number;
  /** Per section of an offer ("" = the collection's product list, or the home strip under "home-strip"). */
  sections: { section: string; views: number; clicks: number }[];
  clicks: number;
  addToCarts: number;
  orders: number;
  revenue: number;
  recentOrders: { number: string; total: number; status: string; createdAt: Date; section: string }[];
  search: { clicks: number; impressions: number };
}

const num = (v: unknown) => Number(v ?? 0) || 0;

export async function promoResults(kind: PromoKind, slug: string, from: Date, to: Date): Promise<PromoResults> {
  const path = kind === "campaign" ? `/offers/${slug}` : `/collections/${slug}`;
  const mark = kind === "campaign" ? `cp:${slug}` : `col:${slug}`;
  const like = `${mark}:%`;
  const fromDay = from.toISOString().slice(0, 10);
  const toDay = to.toISOString().slice(0, 10);

  const [views, sections, carts, orders, recent, search] = await Promise.all([
    siteDb.execute<{ views: number; visitors: number }>(sql`
      select count(*)::int as views, count(distinct visitor_key)::int as visitors
      from site_events where type = 'pageview' and path = ${path} and at >= ${from} and at < ${to}`),
    siteDb.execute<{ section: string; views: number; clicks: number }>(sql`
      select split_part(target, ':', 3) as section,
        count(*) filter (where type = 'promo_view')::int as views,
        count(*) filter (where type = 'promo_click')::int as clicks
      from site_events
      where type in ('promo_view', 'promo_click') and (target = ${mark} or target like ${like}) and at >= ${from} and at < ${to}
      group by 1 order by 2 desc`),
    // add-to-carts in the visits that opened the page or clicked one of its sections
    siteDb.execute<{ n: number }>(sql`
      select count(*)::int as n from site_events a
      where a.type = 'add_to_cart' and a.at >= ${from} and a.at < ${to} and a.session_key <> ''
        and a.session_key in (
          select session_key from site_events
          where at >= ${from} and at < ${to}
            and ((type = 'pageview' and path = ${path}) or (type = 'promo_click' and (target = ${mark} or target like ${like}))))`),
    siteDb.execute<{ n: number; revenue: string }>(sql`
      select count(*)::int as n, coalesce(sum(total), 0)::text as revenue from site_orders
      where attribution ->> ${kind} = ${slug} and status <> 'cancelled' and created_at >= ${from} and created_at < ${to}`),
    siteDb.execute<{ number: string; total: string; status: string; created_at: Date; section: string | null }>(sql`
      select number, total::text, status, created_at, attribution ->> 'section' as section from site_orders
      where attribution ->> ${kind} = ${slug} and created_at >= ${from} and created_at < ${to}
      order by created_at desc limit 20`),
    siteDb.execute<{ clicks: number; impressions: number }>(sql`
      select coalesce(sum(clicks), 0)::int as clicks, coalesce(sum(impressions), 0)::int as impressions
      from site_search_daily where project_id = (select id from site_seo_projects where domain = ${storeHost()}) and page = ${path} and day >= ${fromDay} and day <= ${toDay}`),
  ]);

  const secs = sections.rows.map((r) => ({ section: r.section ?? "", views: num(r.views), clicks: num(r.clicks) }));
  return {
    pageViews: num(views.rows[0]?.views),
    visitors: num(views.rows[0]?.visitors),
    sections: secs,
    clicks: secs.reduce((s, r) => s + r.clicks, 0),
    addToCarts: num(carts.rows[0]?.n),
    orders: num(orders.rows[0]?.n),
    revenue: num(orders.rows[0]?.revenue),
    recentOrders: recent.rows.map((r) => ({ number: r.number, total: num(r.total), status: r.status, createdAt: new Date(r.created_at), section: r.section ?? "" })),
    search: { clicks: num(search.rows[0]?.clicks), impressions: num(search.rows[0]?.impressions) },
  };
}

/** The period a results page shows: the offer's own dates (up to now), or the last N days. */
export function resultsPeriod(range: string, offer: { startsAt: Date | null; endsAt: Date | null } | null, now = Date.now()): { from: Date; to: Date; key: string } {
  const to = new Date(now);
  if (range !== "30" && range !== "90" && offer?.startsAt) {
    const end = offer.endsAt && offer.endsAt.getTime() < now ? offer.endsAt : to;
    return { from: offer.startsAt, to: end, key: "offer" };
  }
  const days = range === "90" ? 90 : 30;
  return { from: new Date(now - days * 86_400_000), to, key: String(days) };
}
