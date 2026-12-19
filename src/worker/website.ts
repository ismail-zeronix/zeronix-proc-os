import { siteDbConfigured } from "@/db/site";
import { pruneEvents, rebuildDaily } from "@/lib/website/analytics";
import { collectRanks, weeklyRankCheck } from "@/lib/website/dataforseo";
import { monthlyAiCheck } from "@/lib/website/dataforseo-tools";
import { dailySearchImport, googleReady, importAiSearch } from "@/lib/website/gsc";
import { indexTick } from "@/lib/website/index-check";
import { eachProject } from "@/lib/website/seo-projects";
import { runPictureQueue } from "@/lib/website/picture-queue";
import { weeklyLinks } from "@/lib/website/backlinks";
import { weeklyBingLinks } from "@/lib/website/bing";
import { pruneCalls } from "@/lib/website/dfs-guard";
import { publishDuePosts } from "@/lib/website/posts";
import { monthlyAudit, runAuditQueue } from "@/lib/website/seo-audit";
import { syncFromSales } from "@/lib/website/web-sales-sync";
import { salesEndedBetween } from "@/lib/website/catalog";
import { campaignsTurnedBetween } from "@/lib/website/campaigns";
import { revalidateSite } from "@/lib/website/revalidate";
import { sendDueReviewRequests } from "@/lib/website/reviews";
import { sendStatusEmail, syncOnlinePayments } from "@/lib/website/store";
import { dubaiDay } from "@/lib/website/traffic";

const TICK_MS = 60_000;
const ROLLUP_MS = 15 * 60_000;
const SALES_SYNC_MS = 5 * 60_000;
const g = globalThis as unknown as { __websiteTimer?: NodeJS.Timeout; __websiteBusy?: boolean; __websiteDown?: boolean; __websiteRollupAt?: number; __websitePrunedOn?: string; __websiteGscOn?: string; __websitePicturesTimer?: NodeJS.Timeout; __websiteSalesAt?: number; __websiteRankOn?: string; __websiteLinksOn?: string; __websiteAiOn?: string; __websiteAuditOn?: string; __seoIndexOff?: Map<number, string>; __seoBackfillOn?: Map<number, string>; __websiteSeoBusy?: boolean; __websiteSaleCheckAt?: number };

/**
 * Public website, on the website's own database: publishes scheduled posts when their time comes, and every 15
 * minutes rolls the tracker's events up for the dashboards (today and yesterday; the last 35 days after a restart).
 * Once a day after 06:00 UAE it imports Google Search Console for every project of the SEO app. Every 5 minutes
 * web orders linked to a Sales order follow it (delivered, paid: web-sales-sync.ts).
 * Without SITE_DATABASE_URL it does nothing, and an outage is logged once, not every minute.
 */
async function tick() {
  if (g.__websiteBusy || !siteDbConfigured()) return;
  g.__websiteBusy = true;
  try {
    const n = await publishDuePosts();
    if (n) console.log(`[website] published ${n} scheduled post(s)`);
    // a sale that started or ended since the last minute, or a campaign that began or finished: refresh the site at once,
    // so pages, JSON-LD and feeds change together
    const checkedAt = g.__websiteSaleCheckAt ?? Date.now() - TICK_MS;
    const now = Date.now();
    const ended = await salesEndedBetween(new Date(checkedAt), new Date(now));
    g.__websiteSaleCheckAt = now;
    if (ended) {
      await revalidateSite(["catalog"]);
      console.log(`[website] ${ended} sale(s) started or ended: site refreshed`);
    }
    const turned = await campaignsTurnedBetween(new Date(checkedAt), new Date(now));
    if (turned.length) {
      await revalidateSite(["campaigns", "catalog"]);
      console.log(`[website] campaign(s) started or ended: ${turned.join(", ")}`);
    }
    if (!g.__websiteRollupAt || Date.now() - g.__websiteRollupAt >= ROLLUP_MS) {
      const today = dubaiDay();
      const from = dubaiDay(new Date(Date.now() - (g.__websiteRollupAt ? 1 : 34) * 86400_000));
      await rebuildDaily(from, today);
      g.__websiteRollupAt = Date.now();
      if (g.__websitePrunedOn !== today) {
        const gone = await pruneEvents();
        if (gone) console.log(`[website] removed ${gone} tracker events older than 13 months`);
        g.__websitePrunedOn = today;
      }
    }
    if (!g.__websiteSalesAt || Date.now() - g.__websiteSalesAt >= SALES_SYNC_MS) {
      g.__websiteSalesAt = Date.now();
      const moved = await syncFromSales();
      if (moved.length) console.log(`[website] from Sales: ${moved.map((m) => `${m.number} ${m.status}`).join(", ")}`);
      for (const m of moved) await sendStatusEmail(m.id, m.status); // the customer hears it is paid / delivered
      // card orders paid at Nomod whose customer never came back to the return page
      const paid = await syncOnlinePayments();
      if (paid.length) console.log(`[website] paid online: ${paid.join(", ")}`);
      // review requests, a few days after delivery (reviews.ts)
      const asked = await sendDueReviewRequests();
      if (asked) console.log(`[website] review request(s) sent: ${asked}`);
    }
    const today = dubaiDay();
    if (g.__websiteGscOn !== today && new Date(Date.now() + 4 * 3600_000).getUTCHours() >= 6) {
      g.__websiteGscOn = today; // once a day, even when it fails (the error shows in the project's settings)
      await eachProject("Search Console import", async (p) => {
        const rows = p.gscBackfilled ? await dailySearchImport(p) : 0; // the first import runs in seoTick
        if (rows) console.log(`[seo] ${p.domain}: imported ${rows} Search Console rows`);
      });
      await eachProject("Google AI import", async (p) => {
        const rows = (await googleReady(p)) ? await importAiSearch(p) : 0;
        if (rows) console.log(`[seo] ${p.domain}: imported ${rows} Google AI rows`);
      });
      void eachProject("Bing links", async (p) => {
        const n = await weeklyBingLinks(p);
        if (n) console.log(`[seo] ${p.domain}: ${n} new links from Bing`);
      });
      await pruneCalls();
    }
    // once a week from Monday 06:00 UAE (a later day when Monday had no budget or credit): Google ranking check
    if (g.__websiteRankOn !== today && new Date(Date.now() + 4 * 3600_000).getUTCHours() >= 6) {
      g.__websiteRankOn = today;
      void eachProject("ranking check", async (p) => {
        const n = await weeklyRankCheck(p);
        if (n) console.log(`[seo] ${p.domain}: ordered a Google ranking check of ${n} keyword(s)`);
      });
    }
    // once a week, the same way: every link to each website
    if (g.__websiteLinksOn !== today && new Date(Date.now() + 4 * 3600_000).getUTCHours() >= 6) {
      g.__websiteLinksOn = today;
      void eachProject("weekly links", async (p) => {
        const n = await weeklyLinks(p);
        if (n) console.log(`[seo] ${p.domain}: ${n} links read`);
      });
    }
    // once a month (first tick of a new month after 06:00 UAE): what AI assistants answer to buyers' questions
    if (g.__websiteAiOn !== today && new Date(Date.now() + 4 * 3600_000).getUTCHours() >= 6) {
      g.__websiteAiOn = today;
      void eachProject("AI answers check", async (p) => {
        const n = await monthlyAiCheck(p);
        if (n) console.log(`[seo] ${p.domain}: AI answers, asked ${n} question(s)`);
      });
    }
    // once a month: crawl the site, test its speed
    if (g.__websiteAuditOn !== today && new Date(Date.now() + 4 * 3600_000).getUTCHours() >= 6) {
      g.__websiteAuditOn = today;
      void eachProject("monthly site check", monthlyAudit);
    }
    if (g.__websiteDown) console.log("[website] website database is back");
    g.__websiteDown = false;
  } catch (e) {
    if (!g.__websiteDown) console.error("[website] website job failed", e);
    g.__websiteDown = true;
  } finally {
    g.__websiteBusy = false;
  }
}

/** Pictures for imported products (picture-queue.ts), apart from tick() so slow downloads never hold up the rest. */
async function picturesTick() {
  if (!siteDbConfigured() || g.__websiteDown) return;
  try {
    const n = await runPictureQueue();
    if (n) console.log(`[website] pictures saved for ${n} imported product(s)`);
  } catch (e) {
    console.error("[website] picture fetch failed:", (e as Error).message);
  }
}

/**
 * The SEO app, apart from tick(): results that arrive later (ordered ranking checks, a running crawl, speed tests), the
 * first 16 months of a newly connected Search Console property, and the Google index check, project by project.
 */
async function seoTick() {
  if (g.__websiteSeoBusy || !siteDbConfigured() || g.__websiteDown) return;
  g.__websiteSeoBusy = true;
  try {
    const n = await collectRanks().catch((e: Error) => {
      console.error("[seo] collecting rankings failed:", e.message);
      return 0;
    });
    if (n) console.log(`[seo] saved ${n} Google ranking(s)`);
    await runAuditQueue().catch((e: Error) => console.error("[seo] site check failed:", e.message));
    // Google refused (no access, daily limit): not asked again until tomorrow
    const today = dubaiDay();
    const off = (g.__seoIndexOff ??= new Map());
    const tried = (g.__seoBackfillOn ??= new Map());
    await eachProject("Google import", async (p) => {
      if (p.gscProperty && !p.gscBackfilled && tried.get(p.id) !== `${today} ${p.gscProperty}`) {
        tried.set(p.id, `${today} ${p.gscProperty}`); // once a day per property, even when it fails
        const rows = await dailySearchImport(p);
        if (rows) console.log(`[seo] ${p.domain}: first import, ${rows} Search Console rows`);
      }
      if (off.get(p.id) !== today)
        await indexTick(p).catch((e: Error) => {
          off.set(p.id, today);
          console.error(`[seo] ${p.domain}: index check stopped for today:`, e.message);
        });
    });
  } finally {
    g.__websiteSeoBusy = false;
  }
}

export function startWebsiteScheduler() {
  if (g.__websiteTimer) return;
  g.__websiteTimer = setInterval(() => void tick(), TICK_MS);
  g.__websiteTimer.unref?.();
  g.__websitePicturesTimer = setInterval(() => void picturesTick(), TICK_MS);
  g.__websitePicturesTimer.unref?.();
  setInterval(() => void seoTick(), TICK_MS).unref?.();
  console.log("[website] scheduled posts checked every minute, analytics rolled up every 15 minutes");
}
