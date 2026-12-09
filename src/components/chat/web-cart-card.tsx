"use client";

import { ChevronDown, ShoppingCart } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { WebCart } from "@/lib/webchat/types";

const aed = (v: string | number) => `AED ${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** What the visitor has in their zeronixtech.com cart, above the conversation. Only the team sees it. */
export function WebCartCard({ cart }: { cart: WebCart }) {
  const [open, setOpen] = useState(true);
  const state = cart.orderNumber ? `Ordered ${cart.orderNumber}` : cart.stage === "checkout" ? "Reached the checkout" : "In the cart";
  return (
    <section className="shrink-0 border-b bg-amber-500/5 px-3 py-1.5 text-xs" aria-label="Their cart">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-1.5 text-left">
        <ShoppingCart className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="font-semibold tabular-nums">{aed(cart.total)}</span>
        <span className={cn("truncate font-medium", cart.orderNumber ? "text-emerald-700 dark:text-emerald-400" : cart.stage === "checkout" ? "text-amber-800 dark:text-amber-300" : "text-muted-foreground")}>
          {state}
          {cart.registered && !cart.orderNumber ? " · signed in" : ""}
        </span>
        <ChevronDown className={cn("ml-auto size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="mt-1 grid max-h-28 gap-0.5 overflow-y-auto">
          {cart.items.map((i) => (
            <li key={i.href} className="flex min-w-0 gap-1.5">
              <span className="shrink-0 tabular-nums">{i.qty} ×</span>
              <a href={i.href} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:underline" title={i.name}>
                {i.name}
              </a>
              <span className="shrink-0 tabular-nums">{aed(Number(i.price) * i.qty)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
