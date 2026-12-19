import { TrendPanel } from "@/components/charts/trend-panel";
import { PhoneCards } from "@/components/phone-cards";
import type { aiVisits, googleAi } from "@/lib/website/ai-search";
import { dayLabel, ListCard, pageOf, SitePath, Stat, type Params } from "./parts";

/** The free parts of AI answers: Google's own AI numbers, and the visits AI assistants send. */

const n = (v: number) => v.toLocaleString("en-US");
const change = (now: number, before: number) => (before ? `${now >= before ? "+" : "−"}${Math.abs(Math.round(((now - before) / before) * 100))}% on the 28 days before` : "");
const th = "px-2 py-1.5 font-medium text-right";
const td = "w-px px-3 py-1.5 text-right tabular-nums whitespace-nowrap";
/** Search Console writes countries with three letters, which Intl cannot name: the ones our websites are seen in. */
const COUNTRY: Record<string, string> = Object.fromEntries(
  "ARE:UAE SAU:Saudi Arabia OMN:Oman QAT:Qatar KWT:Kuwait BHR:Bahrain IRQ:Iraq IRN:Iran JOR:Jordan LBN:Lebanon EGY:Egypt TUR:Türkiye IND:India PAK:Pakistan BGD:Bangladesh LKA:Sri Lanka NPL:Nepal PHL:Philippines IDN:Indonesia MYS:Malaysia SGP:Singapore CHN:China HKG:Hong Kong JPN:Japan VNM:Vietnam THA:Thailand KEN:Kenya UGA:Uganda TZA:Tanzania RWA:Rwanda ETH:Ethiopia SOM:Somalia DJI:Djibouti SDN:Sudan NGA:Nigeria GHA:Ghana CMR:Cameroon ZAF:South Africa ZMB:Zambia ZWE:Zimbabwe COD:DR Congo AGO:Angola MOZ:Mozambique MAR:Morocco DZA:Algeria TUN:Tunisia LBY:Libya USA:United States CAN:Canada MEX:Mexico BRA:Brazil GBR:United Kingdom DEU:Germany FRA:France NLD:Netherlands ITA:Italy ESP:Spain POL:Poland RUS:Russia UKR:Ukraine AUS:Australia NZL:New Zealand"
    .split(/ (?=[A-Z]{3}:)/)
    .map((x) => x.split(":")),
);
const place = (name: string) => (name === "—" || name === "ZZZ" || !name ? "Not known" : (COUNTRY[name] ?? name));

/** Whole weeks from daily rows: a quiet website shows a line and not noise, and a week that is not over yet does not look like a fall. */
function weekly(daily: { day: string; clicks: number; impressions: number }[]) {
  const out = new Map<string, { label: string; impressions: number; clicks: number }>();
  for (const d of daily) {
    const at = new Date(`${d.day}T00:00:00Z`);
    at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
    const key = at.toISOString().slice(0, 10);
    const w = out.get(key) ?? { label: dayLabel(key), impressions: 0, clicks: 0 };
    w.impressions += d.impressions;
    w.clicks += d.clicks;
    out.set(key, w);
  }
  const [first, last] = [daily[0]?.day, daily.at(-1)?.day];
  const sunday = (monday: string) => new Date(Date.parse(`${monday}T00:00:00Z`) + 6 * 86400_000).toISOString().slice(0, 10);
  return [...out].filter(([monday]) => monday >= first! && sunday(monday) <= last!).map(([, w]) => w);
}

export function GoogleAi({ d, site, path, page, params, read }: { d: Awaited<ReturnType<typeof googleAi>>; site: string; path: string; page: number; params: Params; read: boolean }) {
  const weeks = weekly(d.daily);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Shown in Google's AI, 28 days" value={n(d.now.impressions)} hint={change(d.now.impressions, d.before.impressions)} />
        <Stat label="Clicks from it" value={n(d.now.clicks)} hint={change(d.now.clicks, d.before.clicks)} />
        <Stat label="Pages shown" value={n(d.now.pages)} />
        <Stat label="Countries" value={d.countries.length ? d.countries.slice(0, 3).map((c) => place(c.country)).join(", ") : "—"} hint={d.countries.length ? "shown most" : undefined} />
      </div>
      {weeks.length > 1 && <TrendPanel title="Shown in Google's AI" hint="Each week" points={weeks.map((w) => ({ label: w.label, shown: w.impressions }))} series={[{ key: "shown", label: "Times shown", color: "var(--series-1)" }]} />}
      <ListCard
        path={path}
        title="Pages Google's AI uses"
        hint="AI Overviews and AI Mode, last 28 days. Free from Search Console; Google does not say for which searches. Keep these pages right and up to date, and write others the same way."
        empty={read ? "Google's AI has not shown this website in the last 28 days." : "Not read yet. It comes with the next daily Search Console import."}
        total={d.pages.length}
        page={page}
        params={params}
      >
        <div className="overflow-x-auto">
          <PhoneCards>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-3 py-1.5 font-medium">Page</th>
                  <th className={th}>Shown</th>
                  <th className={th}>Clicks</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {pageOf(d.pages, page).map((p) => (
                  <tr key={p.page}>
                    <td className="max-w-0 px-3 py-1.5">
                      <SitePath site={site} path={p.page} />
                    </td>
                    <td className={td}>{n(p.impressions)}</td>
                    <td className={td}>{n(p.clicks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </PhoneCards>
        </div>
      </ListCard>
    </>
  );
}

export function AiVisits({ d, site, path, page, params }: { d: Awaited<ReturnType<typeof aiVisits>>; site: string; path: string; page: number; params: Params }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Visits from AI assistants, 28 days" value={n(d.visits)} />
        <Stat label="Went on to contact or cart" value={n(d.acted)} hint={d.visits ? `${Math.round((d.acted / d.visits) * 100)}% of them` : undefined} />
        <Stat label="Most from" value={d.assistants[0]?.key ?? "—"} hint={d.assistants.slice(0, 3).map((a) => `${a.key} ${n(a.visits)}`).join(" · ") || undefined} />
        <Stat label="Top country" value={d.countries[0] ? place(d.countries[0].key) : "—"} hint={d.countries[0] ? `${n(d.countries[0].visits)} visits` : undefined} />
      </div>
      <ListCard
        path={path}
        title="Pages AI assistants send people to"
        hint="The first page of each visit, counted by our own website. Visitors who blocked counting, or copied the link, are not in it."
        empty="No visits from AI assistants in the last 28 days."
        total={d.pages.length}
        page={page}
        params={params}
      >
        <div className="overflow-x-auto">
          <PhoneCards>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-3 py-1.5 font-medium">Page</th>
                  <th className={th}>Visits</th>
                  <th className={th} title="Pressed contact, opened a chat lead, asked for a quote or used the cart">
                    Contact or cart
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {pageOf(d.pages, page).map((p) => (
                  <tr key={p.key}>
                    <td className="max-w-0 px-3 py-1.5">
                      <SitePath site={site} path={p.key} />
                    </td>
                    <td className={td}>{n(p.visits)}</td>
                    <td className={td}>{n(p.acted)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </PhoneCards>
        </div>
      </ListCard>
    </>
  );
}
