import { Clock, Globe, Laptop, MessagesSquare, UserRound } from "lucide-react";
import Link from "next/link";
import { LIST_PAGE } from "@/components/list-page";
import { Pager, PAGE_SIZE, pageParam } from "@/components/pager";
import { requireApp } from "@/lib/auth/session";
import { ago } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CART_TAB_LABEL, CART_TABS, CART_WHO, CART_WHO_LABEL, cartCounts, cartTabValue, listCarts, senderNames, type CartTab, type CartWho } from "@/lib/website/carts";
import { ABANDON_AFTER_MIN, idleFor, isCartOffer, OFFER_LABEL } from "@/lib/website/carts-core";
import { DismissButton, ReminderDialog } from "./cart-actions";

export const metadata = { title: "Abandoned carts · Zeronix Website" };

const aed = (v: string | number) => `AED ${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const SITE = (process.env.SITE_PUBLIC_URL || "https://zeronixtech.com").replace(/\/+$/, "");

/**
 * Carts from the site's shop that nobody ordered. Each browser's cart is copied to the shop as it changes; after
 * ABANDON_AFTER_MIN minutes without a change and without an order it is abandoned. Registered customers and guests who
 * typed their email at checkout can be emailed a reminder (optionally with free delivery or a percentage off) at once;
 * anonymous guests are known by their session, device, place and how they found the site.
 */
export default async function CartsPage({ searchParams }: PageProps<"/website/carts">) {
  await requireApp("website");
  const sp = await searchParams;
  const tab = (CART_TABS.find((t) => t === sp.tab) ?? "abandoned") as CartTab;
  const who = (CART_WHO.find((w) => w === sp.who) ?? "all") as CartWho;
  const page = pageParam(sp.page);
  const [counts, value, { rows }] = await Promise.all([cartCounts(who), cartTabValue(tab, who), listCarts(tab, who, page, PAGE_SIZE)]);
  const senders = await senderNames(rows.flatMap((r) => r.reminders.map((m) => m.by)));
  const href = (p: { tab?: CartTab; who?: CartWho }) => `/website/carts?tab=${p.tab ?? tab}&who=${p.who ?? who}`;

  return (
    <div className={LIST_PAGE}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-sm font-semibold">Abandoned carts</h1>
        <nav className="flex flex-wrap gap-1">
          {CART_TABS.map((t) => (
            <Link key={t} href={href({ tab: t })} className={cn("rounded-md px-2.5 py-1 text-sm", tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
              {CART_TAB_LABEL[t]} <span className="tabular-nums opacity-70">{counts[t] ?? 0}</span>
            </Link>
          ))}
        </nav>
        <nav className="flex flex-wrap gap-1 border-l pl-3">
          {CART_WHO.map((w) => (
            <Link key={w} href={href({ who: w })} className={cn("rounded-md px-2 py-0.5 text-xs", who === w ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted")}>
              {CART_WHO_LABEL[w]}
            </Link>
          ))}
        </nav>
        <span className="ml-auto text-xs text-muted-foreground">
          {(tab === "abandoned" || tab === "active") && Number(value) > 0 && <span className="font-medium text-foreground">{aed(value)} in these carts · </span>}
          Abandoned after {ABANDON_AFTER_MIN} min with no change and no order. Prices as the visitor saw them, with VAT.
        </span>
      </div>

      {rows.length === 0 && <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">No {CART_TAB_LABEL[tab].toLowerCase()} carts{who === "all" ? "" : ` for ${CART_WHO_LABEL[who].toLowerCase()}`}.</p>}

      <ul className="grid gap-2">
        {rows.map((c) => {
          const registered = c.customerId !== null;
          const last = c.reminders.at(-1);
          const offer = isCartOffer(c.offer) && c.offer ? OFFER_LABEL[c.offer] : "";
          const campaign = c.utm ? Object.entries(c.utm).map(([k, v]) => `${k}: ${v}`).join(" · ") : "";
          return (
            <li key={c.id} className="grid gap-3 rounded-lg border bg-card p-3 lg:grid-cols-[17rem_1fr_15rem]">
              {/* who */}
              <div className="grid content-start gap-0.5 text-sm">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold">{c.name || (c.email ? c.email.split("@")[0] : "Anonymous guest")}</span>
                  <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", registered ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200" : c.email ? "bg-sky-100 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200" : "bg-muted text-muted-foreground")}>
                    {registered ? "Registered" : c.email ? "Guest with email" : "Guest"}
                  </span>
                </span>
                {c.company && <span>{c.company}</span>}
                {c.email && (
                  <a href={`mailto:${c.email}`} className="truncate text-primary hover:underline">
                    {c.email}
                  </a>
                )}
                {c.phone && (
                  <span className="flex gap-2">
                    <a href={`tel:${c.phone}`} className="text-muted-foreground hover:underline">
                      {c.phone}
                    </a>
                    <a href={`https://wa.me/${c.phone.replace(/\D/g, "").replace(/^0(5\d{8})$/, "971$1")}`} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
                      WhatsApp
                    </a>
                  </span>
                )}
                {registered && c.customerSince && (
                  <span className="text-xs text-muted-foreground">
                    Customer since {ago(c.customerSince)}
                    {c.lastLoginAt ? ` · last signed in ${ago(c.lastLoginAt)}` : ""}
                  </span>
                )}
                <span className="font-mono text-[11px] text-muted-foreground" title="The visitor's session id (site analytics) and the browser's cart id">
                  Session {c.sessionKey ? c.sessionKey.slice(0, 10) : "—"} · cart {c.key.slice(0, 8)}
                </span>
              </div>

              {/* what */}
              <div className="grid content-start gap-1.5 text-sm">
                <ul className="grid gap-1">
                  {c.items.map((i) => (
                    <li key={i.slug} className="flex flex-wrap gap-x-2">
                      <span className="tabular-nums">{i.qty} ×</span>
                      <a href={`${SITE}${i.href}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                        {i.name}
                      </a>
                      <span className="ml-auto tabular-nums">{aed(Number(i.price) * i.qty)}</span>
                    </li>
                  ))}
                </ul>
                <p className="border-t pt-1.5 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground tabular-nums">Total {aed(c.total)}</span> · {c.itemCount} {c.itemCount === 1 ? "item" : "items"} ·{" "}
                  {c.stage === "checkout" ? <span className="font-medium text-amber-700 dark:text-amber-300">reached the checkout</span> : "in the cart"}
                </p>
                <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  {c.device && (
                    <span className="inline-flex items-center gap-1">
                      <Laptop className="size-3" /> {c.device}
                    </span>
                  )}
                  {(c.city || c.country) && (
                    <span className="inline-flex items-center gap-1">
                      <Globe className="size-3" /> {[c.city, c.country].filter(Boolean).join(", ")}
                    </span>
                  )}
                  <span>
                    Came from {c.referrer ? c.referrer.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] : "a typed address or bookmark"}
                    {c.landing ? ` · landed on ${c.landing}` : ""}
                  </span>
                  {campaign && <span>{campaign}</span>}
                  {c.lastPage && <span>last on {c.lastPage}</span>}
                </p>
              </div>

              {/* when, and what to do */}
              <div className="grid content-start gap-2 text-sm">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Clock className="size-3.5 text-muted-foreground" />
                  {c.orderNumber ? (
                    <>Ordered {c.orderNumber}{c.orderedAt ? ` · ${ago(c.orderedAt)}` : ""}</>
                  ) : (
                    <>Idle {idleFor(c.updatedAt)}</>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">Started {ago(c.createdAt)}</span>
                {last && (
                  <span className="text-xs text-muted-foreground">
                    Emailed {c.reminders.length > 1 ? `${c.reminders.length}× · last ` : ""}
                    {ago(last.at)} by {senders.get(last.by) ?? "someone"}
                    {last.offer && isCartOffer(last.offer) ? ` · ${OFFER_LABEL[last.offer]}` : ""}
                    {offer && c.offerUsedAt ? " · offer used" : ""}
                  </span>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {!c.orderNumber && c.email && !c.noReminders && <ReminderDialog cart={{ id: c.id, name: c.name, email: c.email, items: c.items }} reminded={c.reminders.length > 0} />}
                  {c.chatId && (
                    <Link href={`/chat/website?c=${c.chatId}`} className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium hover:bg-muted">
                      <MessagesSquare className="size-3.5" /> Their chat
                    </Link>
                  )}
                  {!c.orderNumber && <DismissButton id={c.id} dismissed={!!c.dismissedAt} />}
                </div>
                {c.noReminders && !c.orderNumber && <span className="text-xs text-muted-foreground">Asked for no reminder emails. Call or WhatsApp them instead.</span>}
                {!c.email && !c.orderNumber && (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <UserRound className="size-3" /> No email left: reach them in the chat while they are on the site.
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex">
        <div className="ml-auto">
          <Pager path="/website/carts" params={sp} page={page} total={counts[tab] ?? 0} showSingle />
        </div>
      </div>
    </div>
  );
}
