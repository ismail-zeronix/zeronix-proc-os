import "server-only";
import { and, between, eq, gte, sql } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import type { SeoProject } from "./seo-projects";
import { dubaiDay } from "./traffic";

/**
 * Free AI search numbers for SEO › AI answers:
 * - how often Google's AI Overviews and AI Mode show this website (Search Console; read by gsc.ts importAiSearch);
 * - which AI assistants send visitors, and to which pages (the shop's own tracker, so the shop's website only).
 */

const G = siteSchema.siteAiSearchDaily;
const E = siteSchema.siteEvents;
const back = (days: number) => dubaiDay(new Date(Date.now() - days * 86400_000));

export async function googleAi(p: SeoProject, days = 28) {
  const from = back(days);
  const mine = and(eq(G.projectId, p.id), gte(G.day, from));
  const sums = { clicks: sql<number>`coalesce(sum(${G.clicks}), 0)::int`, impressions: sql<number>`coalesce(sum(${G.impressions}), 0)::int` };
  const [[now], [before], daily, pages, countries] = await Promise.all([
    siteDb.select({ ...sums, pages: sql<number>`count(distinct ${G.page})::int` }).from(G).where(mine),
    siteDb.select(sums).from(G).where(and(eq(G.projectId, p.id), between(G.day, back(days * 2), back(days + 1)))),
    siteDb.select({ day: G.day, ...sums }).from(G).where(and(eq(G.projectId, p.id), gte(G.day, back(90)))).groupBy(G.day).orderBy(G.day),
    siteDb.select({ page: G.page, ...sums }).from(G).where(mine).groupBy(G.page).orderBy(sql`3 desc`, sql`2 desc`),
    siteDb.select({ country: G.country, ...sums }).from(G).where(mine).groupBy(G.country).orderBy(sql`3 desc`).limit(8),
  ]);
  return { now, before, daily, pages, countries };
}

const ASSISTANT: [RegExp, string][] = [
  [/chatgpt|openai/, "ChatGPT"],
  [/perplexity/, "Perplexity"],
  [/gemini|bard/, "Gemini"],
  [/copilot/, "Copilot"],
  [/claude/, "Claude"],
  [/deepseek/, "DeepSeek"],
  [/grok/, "Grok"],
  [/meta\.ai/, "Meta AI"],
];
/** "ChatGPT" from the referrer or the utm source ("chatgpt.com"). */
export const assistantOf = (from: string) => ASSISTANT.find(([r]) => r.test(from.toLowerCase()))?.[1] ?? "Other AI";

/** Visits AI assistants started on the shop's website: by assistant, by the first page opened, and how many went on to contact or cart. */
export async function aiVisits(days = 28) {
  const rows = (await siteDb.execute(sql`
    with ai as (
      select distinct on (${E.sessionKey}) ${E.sessionKey} as s, ${E.at} as at, ${E.path} as path, ${E.country} as country,
             coalesce(nullif(${E.utm}->>'source', ''), ${E.referrer}) as src
      from ${E} where ${E.source} = 'ai' and ${E.type} = 'pageview' and ${E.sessionKey} <> '' and ${E.at} > now() - make_interval(days => ${days})
      order by ${E.sessionKey}, ${E.at})
    select ai.path, ai.country, ai.src, to_char(ai.at + interval '4 hours', 'YYYY-MM-DD') as day,
           exists (select 1 from ${E} e where e.session_key = ai.s and e.type in ('cta_click', 'quote_submit', 'chat_lead', 'add_to_cart')) as acted
    from ai`)) as unknown as { rows: { path: string; country: string; src: string; day: string; acted: boolean }[] };
  const group = (key: (r: (typeof rows.rows)[number]) => string) => {
    const m = new Map<string, { key: string; visits: number; acted: number }>();
    for (const r of rows.rows) {
      const g = m.get(key(r)) ?? { key: key(r), visits: 0, acted: 0 };
      g.visits++;
      if (r.acted) g.acted++;
      m.set(g.key, g);
    }
    return [...m.values()].sort((a, b) => b.visits - a.visits || a.key.localeCompare(b.key));
  };
  return { visits: rows.rows.length, acted: rows.rows.filter((r) => r.acted).length, assistants: group((r) => assistantOf(r.src ?? "")), pages: group((r) => r.path || "/"), countries: group((r) => r.country || "—") };
}
