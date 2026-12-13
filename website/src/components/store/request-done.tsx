"use client";

import { Check, MessageCircle } from "lucide-react";
import { useMemo, useSyncExternalStore } from "react";
import { Action } from "@/components/brand/action";
import { countryByCode } from "@/lib/countries";
import { aed } from "./fields";
import { REQUEST_DONE } from "./request-form";

type Done = {
  reference: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  items: { name: string; mpn: string; qty: number; unitPrice: string | null }[];
  details: { country: string; city: string; address: string; shipping: string; subtotal: string };
};

const SHIPPING: Record<string, string> = {
  zeronix: "Zeronix arranges international shipping",
  agent: "My own cargo agent in Dubai",
  collect: "I collect from Zeronix in Dubai",
  discuss: "Discuss with the sales team",
};

/**
 * After an international order request: the reference and what was sent, read from this tab only (the reply the shop
 * gave, kept in sessionStorage). There is no lookup by reference, so nobody can open someone else's request.
 */
export function RequestDone({ whatsapp = "" }: { whatsapp?: string }) {
  const raw = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        return sessionStorage.getItem(REQUEST_DONE) ?? "";
      } catch {
        return "";
      }
    },
    () => undefined,
  );
  const done = useMemo<Done | null | undefined>(() => {
    if (raw === undefined) return undefined;
    try {
      return raw ? (JSON.parse(raw) as Done) : null;
    } catch {
      return null;
    }
  }, [raw]);
  if (done === undefined) return <div role="status" aria-label="Loading" className="mx-auto h-80 max-w-2xl animate-pulse rounded-card bg-surface-soft" />;
  const country = done ? (countryByCode(done.details?.country)?.name ?? done.details?.country) : "";
  const wa = whatsapp.replace(/\D/g, "");

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-5 rounded-card border border-line/70 bg-panel p-5 sm:p-7">
      <div className="grid justify-items-center gap-3 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-surface-soft text-brand-800">
          <Check className="size-7" strokeWidth={2.25} />
        </span>
        <h1 className="text-xl font-semibold text-ink sm:text-2xl">Thank you! Your order request has been received</h1>
        {done && (
          <p className="text-sm text-muted-ink">
            Reference <span className="font-mono font-semibold text-ink">{done.reference}</span>
          </p>
        )}
        <p className="max-w-lg text-sm text-ink">
          No payment has been collected. Our export sales team will check availability and send you a confirmed quotation with product prices, shipping options, taxes and delivery terms{done?.email ? <>, by email to <b className="font-semibold break-all">{done.email}</b></> : null}.
        </p>
      </div>

      {done && done.items?.length > 0 && (
        <div className="grid gap-3 rounded-xl border border-line/70 p-4 text-sm">
          <ul className="grid gap-2">
            {done.items.map((i) => (
              <li key={i.name} className="flex gap-3">
                <span className="tabular-nums text-muted-ink">{i.qty} ×</span>
                <span className="min-w-0 flex-1">
                  <span className="text-ink">{i.name}</span>
                  {i.mpn && <span className="block text-xs text-muted-ink">Part no. {i.mpn}</span>}
                </span>
                <span className="tabular-nums">{i.unitPrice ? aed(Number(i.unitPrice) * i.qty) : "On request"}</span>
              </li>
            ))}
          </ul>
          <dl className="grid gap-1.5 border-t border-line/70 pt-3">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-ink">Estimated product subtotal</dt>
              <dd className="font-semibold tabular-nums">{aed(done.details.subtotal)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-ink">Export shipping</dt>
              <dd>To be confirmed</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-ink">Destination</dt>
              <dd className="text-right">{[done.details.city, country].filter(Boolean).join(", ")}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-ink">Shipping</dt>
              <dd className="text-right">{SHIPPING[done.details.shipping] ?? done.details.shipping}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-ink">Contact</dt>
              <dd className="text-right break-all">{[done.name, done.company, done.phone].filter(Boolean).join(" · ")}</dd>
            </div>
          </dl>
        </div>
      )}

      <div className="flex flex-wrap justify-center gap-2">
        <Action href="/products">Continue shopping</Action>
        {wa && (
          <a
            href={`https://wa.me/${wa}?text=${encodeURIComponent(done ? `Hi Zeronix, about my order request ${done.reference}` : "Hi Zeronix, about my order request")}`}
            target="_blank"
            rel="noreferrer"
            data-track="request-done-whatsapp"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-line px-5 text-sm font-semibold text-ink transition-colors hover:border-brand-700 hover:bg-surface"
          >
            <MessageCircle className="size-4 text-[#1a9e4b]" /> WhatsApp the export team
          </a>
        )}
      </div>
    </div>
  );
}
