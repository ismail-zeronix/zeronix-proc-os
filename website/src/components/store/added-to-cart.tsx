"use client";

import { Check, X } from "lucide-react";
import { SafeImage as Image } from "@/components/brand/safe-image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cartTotal, useCart, type CartItem } from "@/lib/cart";
import { useCheckoutMode } from "@/lib/delivery-country";
import { aed } from "./fields";

/** Fired by the Add to cart buttons (cart-buttons.tsx); Buy now goes straight to the checkout instead. */
export const ADDED = "zx-cart-added";
export const announceAdded = (item: Omit<CartItem, "qty">, qty: number) => window.dispatchEvent(new CustomEvent(ADDED, { detail: { item, qty } }));

/**
 * "Added to your cart" with the way on (owner 2026-12-10: shoppers added things and then did not find the checkout): the
 * product, the cart total, View cart and Checkout. Under the header on every page, gone after a few seconds or on a tap
 * elsewhere. Mounted once in the root layout.
 */
export function AddedToCart() {
  const items = useCart();
  const request = useCheckoutMode() === "request";
  const pathname = usePathname();
  const [shown, setShown] = useState<{ item: Omit<CartItem, "qty">; qty: number; at: number } | null>(null);

  useEffect(() => {
    const on = (e: Event) => setShown({ ...(e as CustomEvent<{ item: Omit<CartItem, "qty">; qty: number }>).detail, at: Date.now() });
    window.addEventListener(ADDED, on);
    return () => window.removeEventListener(ADDED, on);
  }, []);
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), 7000);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setShown(null);
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", key);
    };
  }, [shown]);
  // a new page closes it
  const [seen, setSeen] = useState(pathname);
  if (seen !== pathname) {
    setSeen(pathname);
    setShown(null);
  }
  if (!shown) return null;
  const count = items.reduce((n, i) => n + i.qty, 0);

  return (
    <div role="status" aria-live="polite" className="fixed inset-x-3 top-3 z-50 mx-auto max-w-sm rounded-2xl border border-line bg-panel p-3.5 shadow-[0_18px_40px_-12px_rgb(27_7_92/0.35)] sm:inset-x-auto sm:right-4 sm:top-20 sm:w-96">
      <div className="flex items-start gap-3">
        <span className="relative size-14 shrink-0 overflow-hidden rounded-lg border border-line/60 bg-panel">{shown.item.image && <Image src={shown.item.image} alt="" fill sizes="56px" className="object-contain p-1" />}</span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-brand-800">
            <Check className="size-4" /> Added to your cart
          </p>
          <p className="mt-0.5 line-clamp-2 text-sm leading-snug text-ink">
            {shown.qty > 1 && <b className="font-semibold tabular-nums">{shown.qty} × </b>}
            {shown.item.name}
          </p>
          <p className="mt-0.5 text-xs text-muted-ink tabular-nums">
            {count === 1 ? "1 item" : `${count} items`} · {aed(cartTotal(items))} {request ? "estimated" : "incl. VAT"}
          </p>
        </div>
        <button type="button" onClick={() => setShown(null)} aria-label="Close" className="-mt-1 -mr-1 grid size-8 shrink-0 place-items-center rounded-full text-muted-ink hover:bg-surface hover:text-ink">
          <X className="size-4" />
        </button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link href="/cart" onClick={() => setShown(null)} className="inline-flex h-11 items-center justify-center rounded-lg border border-brand-900 text-sm font-semibold text-brand-900 hover:bg-surface">
          View cart
        </Link>
        <Link href="/checkout" onClick={() => setShown(null)} data-track="added-checkout" className="inline-flex h-11 items-center justify-center rounded-lg bg-brand-900 text-sm font-semibold text-on-brand hover:bg-brand-800">
          {request ? "Request order" : "Checkout"}
        </Link>
      </div>
    </div>
  );
}
