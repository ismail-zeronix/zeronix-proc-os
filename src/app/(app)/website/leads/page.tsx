import Link from "next/link";
import { Pager, PAGE_SIZE, pageParam } from "@/components/pager";
import { requireApp } from "@/lib/auth/session";
import { ago } from "@/lib/format";
import { cn } from "@/lib/utils";
import { pageTitles } from "@/lib/website/analytics";
import { countryName } from "@/lib/countries";
import { listQuoteRequests, quoteCounts, requestCountries, type LeadFilter } from "@/lib/website/quotes";
import { EXPORT_SHIPPING_LABEL } from "@/lib/website/store-core";
import type { SiteRequestDetails } from "@/lib/website/types";
import { SOURCE_LABEL, type TrafficSource } from "@/lib/website/traffic";
import { LeadActions } from "./lead-row";
import { LIST_PAGE } from "@/components/list-page";

export const metadata = { title: "Leads · Zeronix Website" };

const TABS = [
  { key: "new", label: "New" },
  { key: "converted", label: "Converted" },
  { key: "spam", label: "Spam" },
] as const;

const aed = (v: string | number) => `AED ${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "Get B2B pricing" requests and international order requests from the site. Website chats are in Chat › Website chats (with a site badge). */
export default async function LeadsPage({ searchParams }: PageProps<"/website/leads">) {
  await requireApp("website");
  const sp = await searchParams;
  const tab = String(sp.tab ?? "new");
  const status = (TABS.find((t) => t.key === tab)?.key ?? "new") as "new" | "converted" | "spam";
  const page = pageParam(sp.page);
  const intl = sp.kind === "export";
  const country = intl && typeof sp.country === "string" && /^[A-Z]{2}$/.test(sp.country) ? sp.country : "";
  const filter: LeadFilter = intl ? { kind: "export", country } : {};
  const [rows, counts, countries] = await Promise.all([listQuoteRequests(status, page, PAGE_SIZE, filter), quoteCounts(filter), intl ? requestCountries() : Promise.resolve([])]);
  const href = (p: { tab?: string; kind?: string; country?: string }) => {
    const q = new URLSearchParams({ tab: p.tab ?? status, ...(p.kind ? { kind: p.kind } : {}), ...(p.country ? { country: p.country } : {}) });
    return `/website/leads?${q}`;
  };
  // the page that brought each visitor in (first touch), by name
  const titles = await pageTitles(rows.map(({ r }) => r.landingPath).filter(Boolean));

  return (
    <div className={LIST_PAGE}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-sm font-semibold">Leads</h1>
        <nav className="flex gap-1">
          {TABS.map((t) => (
            <Link key={t.key} href={href({ tab: t.key, kind: intl ? "export" : "", country })} className={cn("rounded-md px-2.5 py-1 text-sm", status === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
              {t.label} <span className="tabular-nums opacity-70">{counts[t.key] ?? 0}</span>
            </Link>
          ))}
        </nav>
        <nav className="flex gap-1 border-l pl-3">
          <Link href={href({})} className={cn("rounded-md px-2.5 py-1 text-sm", !intl ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted")}>
            All
          </Link>
          <Link href={href({ kind: "export" })} className={cn("rounded-md px-2.5 py-1 text-sm", intl ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted")}>
            International
          </Link>
        </nav>
        {intl && countries.length > 1 && (
          <nav className="flex flex-wrap gap-1">
            {["", ...countries].map((c) => (
              <Link key={c || "all"} href={href({ kind: "export", country: c })} className={cn("rounded-full border px-2 py-0.5 text-xs", country === c ? "border-primary bg-primary/10 font-medium" : "text-muted-foreground hover:bg-muted")}>
                {c ? countryName(c) : "Every country"}
              </Link>
            ))}
          </nav>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          B2B pricing and international order requests from the site. Chats are in{" "}
          <Link href="/chat/website" className="underline">
            Website chats
          </Link>
          .
        </span>
      </div>
      {rows.length === 0 && <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">No {status === "new" ? "new requests" : status} yet.</p>}
      <ul className="grid gap-2">
        {rows.map(({ r, industryName }) => (
          <li key={r.id} className="grid gap-3 rounded-lg border bg-card p-3 lg:grid-cols-[16rem_1fr_auto]">
            <div className="grid content-start gap-0.5 text-sm">
              <span className="font-semibold">{r.name}</span>
              {r.company && <span>{r.company}</span>}
              <a href={`mailto:${r.email}`} className="text-primary hover:underline">
                {r.email}
              </a>
              {r.phone && <span className="text-muted-foreground">{r.phone}</span>}
              <span className="text-xs text-muted-foreground">
                {ago(r.createdAt)}
                {r.site ? ` · ${r.site}` : ""}
              </span>
            </div>
            <div className="grid content-start gap-1.5 text-sm">
              {r.kind === "export" && "country" in r.details && <RequestDetails reference={r.reference} d={r.details as SiteRequestDetails} />}
              {r.kind === "export" && r.items.length > 0 && (
                <ul className="grid gap-0.5 text-xs">
                  {r.items.map((i) => (
                    <li key={i.name} className="flex gap-2">
                      <span className="tabular-nums">{i.qty} ×</span>
                      <span className="min-w-0 flex-1 truncate">
                        {i.name}
                        {i.mpn ? <span className="text-muted-foreground"> · {i.mpn}</span> : null}
                      </span>
                      <span className="tabular-nums text-muted-foreground">{i.unitPrice ? aed(Number(i.unitPrice) * i.qty) : "On request"}</span>
                    </li>
                  ))}
                </ul>
              )}
              {r.kind !== "export" && r.items.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {r.items.map((i) => (
                    <li key={i.name} className="rounded-md bg-muted px-2 py-0.5">
                      {i.qty} × {i.name}
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-muted-foreground">
                {[industryName || r.industry, r.users ? `${r.users} users` : "", r.budget && `Budget ${r.budget}`, r.timeline && `Needed ${r.timeline}`].filter(Boolean).join(" · ")}
              </p>
              {r.notes && <p className="whitespace-pre-wrap">{r.notes}</p>}
              {r.landingPath && (
                <p className="truncate text-xs" title={r.firstReferrer || "No referrer"}>
                  First seen on <span className="font-medium">{titles.get(r.landingPath) ?? r.landingPath}</span>
                  {r.source ? ` via ${SOURCE_LABEL[r.source as TrafficSource] ?? r.source}` : ""}
                </p>
              )}
              {(r.sourcePage || r.cta) && (
                <p className="truncate text-xs text-muted-foreground" title={r.sourcePage}>
                  From {r.sourcePage || "the site"}
                  {r.cta ? ` · "${r.cta}"` : ""}
                  {r.utm.source ? ` · ${r.utm.source}${r.utm.campaign ? `/${r.utm.campaign}` : ""}` : ""}
                </p>
              )}
            </div>
            <LeadActions id={r.id} status={r.status} dealId={r.dealId} />
          </li>
        ))}
      </ul>
      <div className="sticky bottom-(--mobile-nav-h) z-20 -mx-1 mt-auto flex min-h-12 items-center border-t bg-background/95 py-2 pr-1 pl-1 backdrop-blur md:pr-20">
        <div className="ml-auto"><Pager path="/website/leads" params={sp} page={page} total={counts[status] ?? 0} showSingle /></div>
      </div>
    </div>
  );
}

/** The international side of a request: where it goes, how it ships, the estimate (no payment was taken). */
function RequestDetails({ reference, d }: { reference: string; d: SiteRequestDetails }) {
  const a = d.agent;
  return (
    <div className="grid gap-1 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-2 text-xs text-sky-950 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="rounded bg-sky-600 px-1.5 py-0.5 font-semibold text-white">International</span>
        <span className="font-semibold">{countryName(d.country)}</span>
        {d.city && <span>{d.city}</span>}
        <span className="font-mono">{reference}</span>
        <span className="ml-auto font-semibold tabular-nums">Est. {aed(d.subtotal)}</span>
      </p>
      <p>
        {EXPORT_SHIPPING_LABEL[d.shipping] ?? d.shipping}
        {d.shipping === "agent" && (a.company || a.contact || a.phone) ? `: ${[a.company, a.contact, a.phone, a.address].filter(Boolean).join(", ")}` : ""}
      </p>
      <p className="text-sky-900/80 dark:text-sky-200/80">
        {[d.customerType === "business" ? "Business" : "Individual", d.taxNumber && `Tax no. ${d.taxNumber}`, d.whatsapp && `WhatsApp ${d.whatsapp}`, [d.address, d.postalCode].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}
      </p>
    </div>
  );
}
