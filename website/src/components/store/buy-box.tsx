"use client";

import { Globe2, Lock, MessageCircle, ShieldCheck, ShoppingCart, Truck } from "lucide-react";
import type { CardBadge } from "@/lib/badges";
import { savingPercent } from "@/lib/badges";
import { SafeImage as Image } from "@/components/brand/safe-image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { cart, type CartItem } from "@/lib/cart";
import { useDeliveryCountry } from "@/lib/delivery-country";
import { openDeliverTo } from "@/components/layout/deliver-to";
import { deliveryZones, emirateList, type DeliveryRules } from "@/lib/delivery";
import { useStoreInfo } from "@/lib/store-info";
import { StockLabel, type Stock } from "./stock";
import { AddToCart } from "./cart-buttons";
import { PaymentBadges } from "./payment-badges";
import { QtyStepper } from "./cart-view";
import { aed, priceText } from "./fields";

/**
 * The trust row: delivery, and the warranty only when the product states its own (owner 2026-12-15: some products are
 * international versions, so the page never promises a UAE warranty or a tax invoice in general).
 */
const trust = (warranty: string, intl: boolean) => [
  intl ? { icon: Globe2, text: "International shipping" } : { icon: Truck, text: "Delivery across the UAE" },
  ...(warranty ? [{ icon: ShieldCheck, text: warranty }] : []),
  { icon: Lock, text: "Secure checkout" },
];

/**
 * Product page for products sold online: price with VAT, quantity, Add to cart and Buy now, the trust row and the B2B
 * way out. On phones the buttons live in a bar fixed to the bottom of the screen (price, Add to cart, Buy now), the
 * app-store pattern; the page hides the tab bar so the two never stack. Desktop (owner 2026-11-29): once the box has
 * scrolled out of view, a slim bar slides in under the pinned category bar (picture, name, price, Add to cart, Buy now).
 * Delivering outside the UAE (the header's "Deliver to", owner 2026-12-13): the price is indicative, Buy now becomes
 * Request order (the checkout then sends an order request, no payment), and UAE delivery charges and ways to pay are hidden.
 */

export function BuyBox({
  item,
  quoteHref,
  stock,
  own = false,
  whatsapp = "",
  was = null,
  saleEnds = null,
  warranty = "",
  badges = [],
}: {
  item: Omit<CartItem, "qty">;
  quoteHref: string;
  stock?: Stock;
  own?: boolean;
  whatsapp?: string;
  /** The list price ("4699.00") while a sale runs; item.price is then the sale price. */
  was?: string | null;
  /** ISO time the sale ends, when it has an end. */
  saleEnds?: string | null;
  /** The product's own warranty line ("1 year international"); "" shows none. */
  warranty?: string;
  /** "15% OFF", Hot...: shown above the price. */
  badges?: CardBadge[];
}) {
  const router = useRouter();
  const store = useStoreInfo();
  const country = useDeliveryCountry();
  const intl = country.code !== "AE";
  const rules = intl ? undefined : store?.delivery;
  const buyLabel = intl ? "Request order" : "Buy now";
  const vatShort = intl ? "Indicative price" : "Incl. VAT";
  const [qty, setQty] = useState(1);
  const price = Number(item.price);
  const box = useRef<HTMLDivElement>(null);
  const [past, setPast] = useState(false);
  const [top, setTop] = useState(0);

  // desktop bar: shown once the whole box has gone up behind the pinned category bar, and placed right under that bar
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const bar = document.querySelector<HTMLElement>("[data-category-bar]");
    const h = bar?.offsetHeight ?? 0;
    const io = new IntersectionObserver(
      ([e]) => {
        const gone = !e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0);
        if (gone) setTop(bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 0);
        setPast(gone);
      },
      { rootMargin: `-${h}px 0px 0px 0px` },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const buyNow = () => {
    cart.add(item, qty);
    router.push("/checkout");
  };

  return (
    <>
      <div ref={box} className="grid gap-3 rounded-card border border-line/70 bg-panel p-3.5 sm:gap-4 sm:p-5">
        <div>
          {badges.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Offers">
              {badges.map((b) => (
                <li key={b.label} className={cn("rounded-md px-2 py-0.5 text-xs font-bold tracking-wide uppercase", b.className)}>
                  {b.label}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={cn("font-heading text-xl font-semibold tracking-tight tabular-nums sm:text-3xl", was && Number(was) > price ? "text-red-700" : "text-ink")}>
              {priceText(item.price)}
              {was && Number(was) > price && <s className="ml-2 align-middle text-sm font-medium text-muted-ink sm:text-base">{priceText(was)}</s>}
            </p>
            {stock && <StockLabel value={stock} className="rounded-full bg-surface-soft px-2.5 py-1 text-xs" />}
          </div>
          {was && Number(was) > price && (
            <p className="text-xs font-semibold text-red-700 sm:text-sm">
              You save {aed(Number(was) - price)} ({savingPercent(item.price, was)}%)
              {saleEnds && <> · offer ends {new Date(saleEnds).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Dubai" })}</>}
            </p>
          )}
          {intl ? (
            <p className="text-xs text-muted-ink">
              Indicative price. International shipping charges will be confirmed by our export team. Delivering to{" "}
              <button type="button" onClick={openDeliverTo} className="font-semibold text-brand-700 underline-offset-2 hover:underline">
                {country.name}
              </button>
              .
            </p>
          ) : (
            <p className="text-xs text-muted-ink">
              Incl. 5% VAT ({aed(price - price / 1.05)})
            </p>
          )}
        </div>
        {/* phones: quantity only (the buttons are in the bottom bar); from sm: quantity and both buttons */}
        <div className="flex items-center gap-3 sm:grid sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] sm:gap-2">
          <span className="text-sm text-muted-ink sm:hidden">Quantity</span>
          <QtyStepper value={qty} onChange={(n) => setQty(Math.max(1, Math.min(100, n)))} label={item.name} />
          <AddToCart item={item} qty={qty} label className="hidden h-11 whitespace-nowrap sm:inline-flex" />
          <button type="button" onClick={buyNow} className="hidden h-11 items-center justify-center rounded-lg bg-brand-900 px-5 text-sm font-semibold whitespace-nowrap text-on-brand transition-colors hover:bg-brand-800 sm:inline-flex" data-track="buy-now">
            {buyLabel}
          </button>
        </div>
        <ul className="grid grid-cols-3 gap-2 border-t border-line/70 pt-3 sm:pt-4">
          {trust(warranty, intl).map((t) => (
            <li key={t.text} className="flex flex-col items-center gap-1.5 text-center text-[0.6875rem] leading-tight text-muted-ink sm:flex-row sm:text-left sm:text-xs">
              <t.icon className="size-4 shrink-0 text-brand-700" strokeWidth={1.75} />
              {t.text}
            </li>
          ))}
        </ul>
        {store?.deliveryNote && !intl && <p className="-mt-1 text-xs text-ink">{store.deliveryNote}</p>}
        {rules && <DeliveryNote rules={rules} goods={price * qty} />}
        {intl && <p className="-mt-1 text-xs text-ink">No payment now: send an order request and our export team replies with a quotation, including shipping options.</p>}
        {/* ways to pay (owner 2026-12-15): card marks + "Secure online payment by Nomod", then COD / bank chips */}
        {!intl && <PaymentBadges />}
        {whatsapp && !own && (
          <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hi, I have a question about the ${item.name}.`)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-950" data-track="buybox-whatsapp">
            <MessageCircle className="size-3.5" /> Questions? Ask us on WhatsApp
          </a>
        )}
        <Link href={quoteHref} className="text-xs font-semibold text-brand-700 hover:text-brand-950">
          Buying 10 or more for your company? Get a B2B quote →
        </Link>
      </div>

      {/* desktop: the buy bar under the header once the box has scrolled away */}
      <div
        inert={!past}
        style={{ top }}
        className={cn(
          "fixed inset-x-0 z-20 hidden border-b border-line bg-white/95 shadow-[0_10px_24px_-16px_rgb(27_7_92/0.35)] backdrop-blur-xl transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none lg:block",
          past ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-3 opacity-0",
        )}
      >
        <div className="container-site flex h-16 items-center gap-4">
          {item.image && (
            <span className="relative size-11 shrink-0 overflow-hidden rounded-md bg-surface-soft">
              <Image src={item.image} alt={item.name} fill sizes="44px" className="object-contain p-1" />
            </span>
          )}
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{item.name}</p>
          <p className="shrink-0 text-right leading-tight">
            <span className="block text-lg font-bold text-ink tabular-nums">{priceText(item.price)}</span>
            <span className="block text-[0.6875rem] text-muted-ink">{qty > 1 ? `${qty} × ${vatShort.toLowerCase()}` : vatShort}</span>
          </p>
          <AddToCart item={item} qty={qty} label className="h-10 whitespace-nowrap" />
          <button type="button" onClick={buyNow} className="inline-flex h-10 items-center justify-center rounded-lg bg-brand-900 px-5 text-sm font-semibold whitespace-nowrap text-on-brand transition-colors hover:bg-brand-800" data-track="buy-now-sticky">
            {buyLabel}
          </button>
        </div>
      </div>

      {/* phones: the buy bar, always at the bottom of the screen */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] backdrop-blur-xl sm:hidden">
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 leading-tight">
            <span className="block text-base font-bold text-ink tabular-nums">{priceText(item.price)}</span>
            <span className="block text-[0.6875rem] text-muted-ink">{qty > 1 ? `${qty} × ${vatShort.toLowerCase()}` : vatShort}</span>
          </p>
          <AddToCart item={item} qty={qty} className="size-11 border border-brand-900 bg-panel text-brand-900 hover:bg-surface" />
          <button type="button" onClick={buyNow} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-900 px-6 text-sm font-semibold whitespace-nowrap text-on-brand transition-colors hover:bg-brand-800" data-track="buy-now-bar">
            <ShoppingCart className="size-4" /> {buyLabel}
          </button>
        </div>
      </div>
    </>
  );
}

/**
 * Delivery under the buy buttons, for this quantity. One line when every emirate pays the same; when they differ, what is
 * free already (or the lowest free-delivery amount) and the charges by emirate behind a toggle.
 */
function DeliveryNote({ rules, goods }: { rules: DeliveryRules; goods: number }) {
  const zones = deliveryZones(rules);
  const freeNow = (z: (typeof zones)[number]) => z.fee === 0 || (z.freeAbove > 0 && goods >= z.freeAbove);
  if (zones.every(freeNow)) return <p className="-mt-1 text-xs font-semibold text-brand-700">{zones.every((z) => z.fee === 0) ? "Free delivery across the UAE" : "This order delivers free across the UAE."}</p>;
  if (zones.length === 1) {
    const z = zones[0];
    return (
      <p className="-mt-1 text-xs text-muted-ink">
        {z.freeAbove > 0 ? <>Free delivery on orders from {priceText(z.freeAbove.toFixed(2))}, otherwise {priceText(z.fee.toFixed(2))}.</> : <>Delivery {priceText(z.fee.toFixed(2))}.</>}
      </p>
    );
  }
  const free = zones.filter(freeNow).flatMap((z) => z.emirates);
  const amounts = zones.filter((z) => !freeNow(z) && z.freeAbove > 0).map((z) => z.freeAbove);
  return (
    <details className="group -mt-1 text-xs text-muted-ink">
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        {free.length ? (
          <span className="font-semibold text-brand-700">Delivers free to {emirateList(free)}. </span>
        ) : amounts.length ? (
          <>Free delivery from {priceText(Math.min(...amounts).toFixed(2))}. </>
        ) : null}
        <span className="font-semibold text-brand-700 underline-offset-2 group-open:underline hover:underline">Charges by emirate</span>
      </summary>
      <ul className="mt-1.5 grid gap-1">
        {zones.map((z) => (
          <li key={z.emirates.join()}>
            <span className="text-ink">{emirateList(z.emirates)}:</span>{" "}
            {freeNow(z) ? "free" : <>{priceText(z.fee.toFixed(2))}{z.freeAbove > 0 && <>, free from {priceText(z.freeAbove.toFixed(2))}</>}</>}
          </li>
        ))}
        <li>Collecting from our office in Bur Dubai is always free.</li>
      </ul>
    </details>
  );
}
