# Website app (portal side)

Server code for the public website's control panel (WEBSITE-PLAN.md, TASKS.md Phase 17):

- posts and the Markdown import;
- the SEO app (`src/app/(app)/seo/`): one project per website (`seo-projects.ts`). Every SEO function takes the project it works for; the Google and DataForSEO logins and the monthly budget are shared. Links: `seo-links-core.ts` (requests, answers, Ahrefs and Search Console files) and `backlinks.ts` (the saved list; a link is marked lost only after a complete read). Look up a site and Keyword research: `seo-lookup-core.ts` and `seo-lookup.ts` (`site_seo_lookups`, shared by all projects, asked again after 7 days). Both take an `Asker`, so tests answer with samples and spend nothing. Every paid request goes through `dataforseo.ts` `call`, which asks the spending guard (`dfs-guard-core.ts`, `dfs-guard.ts`: month, day and hour limits, answers used again, the list `site_seo_calls`); `dfs-price.ts` prices a bulk button before it runs. Free sources: `bing-core.ts` and `bing.ts` (links, related searches), `ai-search.ts` (Google's AI numbers read by `gsc.ts`, visits from AI assistants). The Guide's text is in `src/app/(app)/seo/[site]/guide/`;
- the site settings;
- the read-only site API;
- the analytics events and rollups;
- the Search Console import, one property per project.

The admin pages are in `src/app/(app)/website/`, and the API the public site calls is in `src/app/api/site/`.

The public site itself is in the top-level `website/` folder and has its own Docker image.

**Claude connector.** `agent-catalog.ts` (with the pure `agent-catalog-core.ts`) is the catalogue as the MCP Website tools see it: allowlisted output with no procurement data, compare-and-set writes, and `catalog-audit.ts` for the change trail (portal price edits and Import listing write there too). The rule for which price counts during a sale is `effectivePrice` in `store-core.ts`; use it everywhere a price is shown, charged or sent to a feed.

**Database.** Everything here reads and writes the website's **own database** through `siteDb` (`src/db/site.ts`, tables in `src/db/site-schema.ts`, migrations in `src/db/site-migrations/`, `npm run db:site:generate`). Nothing outside the Website code may import it; a test checks that. A link to a ZeronixOS record (a user, a procurement product, a CRM deal) is a plain id, and the code reads that record with `db` from the ZeronixOS database (`authors.ts`, `searchPortalProducts`, `lead-actions.ts`).
