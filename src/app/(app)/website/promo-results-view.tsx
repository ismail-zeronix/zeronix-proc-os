import Link from "next/link";
import { BackButton } from "@/components/back-button";
import { LIST_PAGE } from "@/components/list-page";
import { cn } from "@/lib/utils";
import type { PromoResults } from "@/lib/website/promo-results";

const aed = (n: number) => `AED ${n.toLocaleString("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dubai" });
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 1000) / 10}%` : "–");

/**
 * Results of one offer page or collection: visits, section views and clicks, add-to-carts, orders and revenue, and
 * Google search. Server-rendered from promoResults(); the period is a ?range= link (offer dates, 30 or 90 days).
 */
export function PromoResultsView(props: {
  title: string;
  kindLabel: string;
  back: string;
  editHref: string;
  publicHref: string | null;
  results: PromoResults;
  from: Date;
  to: Date;
  ranges: { key: string; label: string; href: string }[];
  rangeKey: string;
  sectionLabel: (id: string) => string;
}) {
  const r = props.results;
  const tiles = [
    { label: "Page views", value: r.pageViews.toLocaleString(), hint: `${r.visitors.toLocaleString()} visitors` },
    { label: "Clicks", value: r.clicks.toLocaleString(), hint: "on sections and products" },
    { label: "Added to cart", value: r.addToCarts.toLocaleString(), hint: "in visits that came here" },
    { label: "Orders", value: r.orders.toLocaleString(), hint: `${pct(r.orders, r.visitors)} of visitors` },
    { label: "Revenue", value: aed(r.revenue), hint: "orders not cancelled, incl. VAT" },
    { label: "Google search", value: r.search.clicks.toLocaleString(), hint: `clicks · ${r.search.impressions.toLocaleString()} views` },
  ];
  return (
    <div className={LIST_PAGE}>
      <div className="flex flex-wrap items-center gap-2">
        <BackButton fallback={props.back} />
        <h1 className="text-sm font-semibold">
          Results · <span className="font-normal">{props.title}</span>
        </h1>
        <nav className="flex flex-wrap gap-1">
          {props.ranges.map((t) => (
            <Link key={t.key} href={t.href} className={cn("rounded-md px-2.5 py-1 text-sm", props.rangeKey === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
              {t.label}
            </Link>
          ))}
        </nav>
        <span className="text-xs text-muted-foreground">
          {day(props.from)} – {day(props.to)}
        </span>
        <span className="ml-auto flex gap-3 text-sm">
          <Link href={props.editHref} className="text-primary hover:underline">
            Edit {props.kindLabel}
          </Link>
          {props.publicHref && (
            <a href={props.publicHref} target="_blank" rel="noreferrer" className="text-primary hover:underline">
              Open page
            </a>
          )}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-lg border bg-card p-3">
            <p className="text-xs text-muted-foreground">{t.label}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{t.value}</p>
            <p className="text-[11px] text-muted-foreground">{t.hint}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-2 lg:grid-cols-2">
        <section className="rounded-lg border bg-card">
          <h2 className="border-b px-3 py-2 text-sm font-semibold">By section</h2>
          {r.sections.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No views yet in this period.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-1.5 text-left font-normal">Section</th>
                  <th className="w-px whitespace-nowrap px-2 py-1.5 text-right font-normal sm:px-3">Seen</th>
                  <th className="w-px whitespace-nowrap px-2 py-1.5 text-right font-normal sm:px-3">Clicks</th>
                  <th className="w-px whitespace-nowrap px-2 py-1.5 text-right font-normal sm:px-3">Rate</th>
                </tr>
              </thead>
              <tbody>
                {r.sections.map((s) => (
                  <tr key={s.section} className="border-t">
                    <td className="max-w-0 truncate px-3 py-1.5">{props.sectionLabel(s.section)}</td>
                    <td className="w-px whitespace-nowrap px-2 py-1.5 text-right tabular-nums sm:px-3">{s.views.toLocaleString()}</td>
                    <td className="w-px whitespace-nowrap px-2 py-1.5 text-right tabular-nums sm:px-3">{s.clicks.toLocaleString()}</td>
                    <td className="w-px whitespace-nowrap px-2 py-1.5 text-right tabular-nums sm:px-3">{pct(s.clicks, s.views)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="rounded-lg border bg-card">
          <h2 className="border-b px-3 py-2 text-sm font-semibold">Orders from this {props.kindLabel}</h2>
          {r.recentOrders.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No orders yet in this period. An order counts here when the buyer&apos;s last offer or collection in that visit was this one.</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {r.recentOrders.map((o) => (
                  <tr key={o.number} className="border-t first:border-t-0">
                    <td className="px-3 py-1.5">
                      <Link href={`/website/orders?tab=${o.status}`} className="font-medium text-primary hover:underline">
                        {o.number}
                      </Link>
                    </td>
                    <td className="px-3 py-1.5 text-muted-foreground">{day(o.createdAt)}</td>
                    <td className="max-w-0 truncate px-3 py-1.5 text-muted-foreground">{o.section ? props.sectionLabel(o.section) : ""}</td>
                    <td className={cn("px-3 py-1.5 text-xs", o.status === "cancelled" && "text-destructive")}>{o.status}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{aed(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
      <p className="text-[11px] text-muted-foreground">
        From the site&apos;s own counter (no cookies; bots left out) and Google Search Console, which is about 2 days behind. Visitors who blocked scripts are not counted.
      </p>
    </div>
  );
}
