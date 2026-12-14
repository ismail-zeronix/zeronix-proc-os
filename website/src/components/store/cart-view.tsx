"use client";

import { MessageCircle, Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { SafeImage as Image } from "@/components/brand/safe-image";
import Link from "next/link";
import { Action } from "@/components/brand/action";
import { cart, cartTotal, useCart } from "@/lib/cart";
import { deliveryFee, deliveryZones, freeDeliveryProgress, type DeliveryRules } from "@/lib/delivery";
import { useStoreInfo } from "@/lib/store-info";
import { useDeliveryCountry } from "@/lib/delivery-country";
import { openDeliverTo } from "@/components/layout/deliver-to";
import { aed, FreeDeliveryBar, priceText, RequestTotals, Totals, TrustNotes } from "./fields";
import { PaymentBadges } from "./payment-badges";

/** Quantity stepper used by the cart and the product buy box. */
export function QtyStepper({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <span className="inline-flex h-10 items-center rounded-lg border border-line bg-panel">
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= 1} aria-label={`One less ${label}`} className="grid size-10 place-items-center text-brand-900 disabled:opacity-30">
        <Minus className="size-4" />
      </button>
      <input
        aria-label={`How many ${label}`}
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")) || 1)}
        className="w-9 bg-transparent text-center text-sm font-semibold tabular-nums outline-none"
      />
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= 100} aria-label={`One more ${label}`} className="grid size-10 place-items-center text-brand-900 disabled:opacity-30">
        <Plus className="size-4" />
      </button>
    </span>
  );
}

/** The charge before the address is known: exact when every emirate pays the same for this cart, otherwise "at checkout". */
function cartDelivery(rules: DeliveryRules | undefined, goods: number): number | undefined {
  if (!rules) return undefined;
  const fees = new Set(deliveryZones(rules).flatMap((z) => z.emirates.map((em) => deliveryFee(rules, goods, "delivery", em))));
  return fees.size === 1 ? [...fees][0] : undefined;
}

/** The cart; `whatsapp` (the brand number) adds "Order on WhatsApp" with the cart written out. */
export function CartView({ whatsapp = "" }: { whatsapp?: string }) {
  const items = useCart();
  const store = useStoreInfo();
  const country = useDeliveryCountry();
  const intl = country.code !== "AE";
  if (!items.length) {
    return (
      <div className="grid justify-items-center gap-3 rounded-card border border-line/70 bg-panel px-5 py-12 text-center">
        <ShoppingCart className="size-8 text-brand-700" strokeWidth={1.5} />
        <p className="text-lg font-semibold text-ink">Your cart is empty</p>
        <p className="max-w-sm text-sm text-muted-ink">Add laptops, desktops, monitors and accessories with a price. For servers and bulk orders, ask us for a B2B quote.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Action href="/products">Shop products</Action>
          <Action href="/quote" variant="outline" arrow={false}>
            Get a B2B quote
          </Action>
        </div>
      </div>
    );
  }
  const total = cartTotal(items);
  const count = items.reduce((n, i) => n + i.qty, 0);
  const rules = store?.delivery;
  const progress = freeDeliveryProgress(rules, total);
  const wa = whatsapp.replace(/\D/g, "");
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <ul className="grid gap-2.5">
        {items.map((i) => (
          <li key={i.slug} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3 rounded-card border border-line/70 bg-panel p-3 sm:grid-cols-[5.5rem_minmax(0,1fr)_auto] sm:items-center">
            <Link href={i.href} className="relative aspect-square overflow-hidden rounded-inner bg-panel">
              {i.image ? <Image src={i.image} alt="" fill sizes="88px" className="object-contain p-1" /> : <span className="grid h-full place-items-center bg-surface-soft text-xs text-muted-ink">No photo</span>}
            </Link>
            <div className="grid min-w-0 gap-1">
              <Link href={i.href} className="line-clamp-2 text-sm leading-snug font-semibold text-ink hover:text-brand-700">
                {i.name}
              </Link>
              <span className="text-sm font-bold text-ink tabular-nums">{priceText(i.price)}</span>
            </div>
            <div className="col-span-2 flex items-center justify-between gap-3 sm:col-span-1 sm:justify-end">
              <QtyStepper value={i.qty} onChange={(n) => cart.setQty(i.slug, n)} label={i.name} />
              <button type="button" onClick={() => cart.remove(i.slug)} aria-label={`Remove ${i.name}`} className="grid size-10 place-items-center rounded-full text-muted-ink transition-colors hover:bg-surface hover:text-brand-900">
                <Trash2 className="size-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <aside className="grid gap-4 rounded-card border border-line/70 bg-panel p-4 lg:sticky lg:top-16">
        <h2 className="flex items-baseline justify-between text-base font-semibold text-ink">
          Order summary <span className="text-xs font-normal text-muted-ink">{count === 1 ? "1 item" : `${count} items`}</span>
        </h2>
        <p className="-mt-2 text-xs text-muted-ink">
          Delivering to{" "}
          <button type="button" onClick={openDeliverTo} className="font-semibold text-brand-800 underline-offset-2 hover:underline">
            {country.name}
          </button>
        </p>
        {intl ? (
          <>
            <RequestTotals goods={total} />
            <div className="grid gap-1.5">
              <Action href="/checkout" className="justify-center">
                Submit order request
              </Action>
              <p className="text-center text-xs text-muted-ink">No payment required. Our sales team will contact you with a confirmed quotation, including shipping options.</p>
            </div>
          </>
        ) : (
          <>
            {progress && <FreeDeliveryBar {...progress} />}
            <Totals goods={total} delivery={cartDelivery(rules, total)} note="Final prices are confirmed at checkout." />
            <div className="grid gap-1.5">
              <Action href="/checkout" className="justify-center">
                Checkout
              </Action>
              <p className="text-center text-xs text-muted-ink">No account needed · takes a minute</p>
            </div>
          </>
        )}
        {wa && (
          <a
            href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hi Zeronix, I would like to order:\n${items.map((i) => `${i.qty} x ${i.name}`).join("\n")}\nTotal ${aed(total)}`)}`}
            target="_blank"
            rel="noreferrer"
            data-track="cart-whatsapp"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-line text-sm font-semibold text-ink transition-colors hover:border-brand-700 hover:bg-surface"
          >
            <MessageCircle className="size-4 text-[#1a9e4b]" /> Order on WhatsApp
          </a>
        )}
        <Link href="/quote" className="text-center text-xs font-semibold text-brand-800 hover:text-brand-950">
          Buying 10 or more? Get a B2B quote
        </Link>
        <TrustNotes />
        {!intl && <PaymentBadges others={false} />}
      </aside>
    </div>
  );
}
