"use client";

import { Lock, PackageCheck, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pagination } from "@/components/catalog/pagination";
import type { SiteWholesaleResponse, SiteWholesaleRow } from "@/lib/contract";
import { cn } from "@/lib/utils";

/**
 * The wholesale list (owner 2026-11-29: changing a tab must not reload the page). The first view comes from the
 * server, so search engines see the rows. After that, category tabs, brands, search and page numbers fetch only the
 * list (/api/wholesale) and update the address bar; the rest of the page stays put. Every link is still a real
 * /wholesale?... address, so it works without JavaScript and can be shared. Rows carry data-gate for the price popup.
 */

export type WholesaleParams = { category?: string; brand?: string; q?: string; page?: string };

const TITLE = "Wholesale Laptops & IT Price List in Dubai";

/** /wholesale?category=..&brand=..&q=..&page=.. with the empty ones left out. */
export function wholesaleHref(s: WholesaleParams, change: Partial<WholesaleParams> = {}) {
  const next = { ...s, ...change };
  const q = new URLSearchParams(Object.entries(next).filter((e): e is [string, string] => Boolean(e[1]) && !(e[0] === "page" && e[1] === "1")));
  return `/wholesale${q.size ? `?${q}` : ""}`;
}

const paramsOf = (url: URL): WholesaleParams => ({
  category: url.searchParams.get("category") || undefined,
  brand: url.searchParams.get("brand") || undefined,
  q: url.searchParams.get("q") || undefined,
  page: url.searchParams.get("page") || undefined,
});

export const ago = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400_000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
};

/** The quote form for one product (the same address page-parts quoteLink builds), the no-JavaScript fallback. */
const quoteLink = (p: { product: string }) => `/quote?${new URLSearchParams(p)}`;

const label = (r: SiteWholesaleRow) => [r.brand, r.model, r.partNumber].filter(Boolean).join(" ");

export function WholesaleList({ initial, params: first }: { initial: SiteWholesaleResponse; params: WholesaleParams }) {
  const [list, setList] = useState(initial);
  const [s, setS] = useState(first);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLElement>(null);
  const asked = useRef(0);

  const load = useCallback(async (next: WholesaleParams, push: boolean) => {
    const ticket = ++asked.current;
    setS(next);
    setBusy(true);
    const qs = wholesaleHref(next).slice("/wholesale".length);
    const res = await fetch(`/api/wholesale${qs}`).catch(() => null);
    const data = res?.ok ? ((await res.json().catch(() => null)) as SiteWholesaleResponse | null) : null;
    if (ticket !== asked.current) return; // a newer click won
    setBusy(false);
    if (!data) {
      window.location.href = wholesaleHref(next); // fall back to a normal page load
      return;
    }
    setList(data);
    if (push) window.history.pushState(null, "", wholesaleHref(next));
    // a new page of rows starts at the top of the list, not wherever the visitor was
    const top = box.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) box.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  // back and forward buttons walk through the tabs the visitor opened
  useEffect(() => {
    const onPop = () => void load(paramsOf(new URL(window.location.href)), false);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [load]);

  // any /wholesale link inside the list (tabs, brands, page numbers) loads in place
  const onClickCapture = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
    if (!a || a.dataset.gate !== undefined || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const url = new URL(a.href, window.location.href);
    if (url.origin !== window.location.origin || url.pathname !== "/wholesale") return;
    e.preventDefault();
    void load(paramsOf(url), true);
  };

  const page = Math.max(1, Number(s.page) || 1);
  const pages = Math.ceil(list.total / list.pageSize);
  const all = list.categories.reduce((n, c) => n + c.count, 0);

  return (
    <section ref={box} id="list" onClickCapture={onClickCapture} className="container-site mt-1.5 scroll-mt-28 sm:mt-3">
      <div className="-mx-3 grid gap-3 bg-panel px-3 py-3 sm:mx-0 sm:gap-4 sm:rounded-xl sm:px-5 sm:py-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-h2">{TITLE}</h2>
            <p className="mt-1 text-sm text-muted-ink">New, sealed stock offered in the last 14 days. Prices change daily, so we confirm each one when you ask.</p>
          </div>
          <form
            action="/wholesale"
            onSubmit={(e) => {
              e.preventDefault();
              const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
              void load({ category: s.category, q: q || undefined }, true);
            }}
            className="flex w-full gap-2 lg:w-auto"
          >
            {s.category && <input type="hidden" name="category" value={s.category} />}
            <label className="relative flex-1 lg:w-72">
              <Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-ink" />
              <input key={s.q ?? ""} name="q" defaultValue={s.q} placeholder="Model, part number or spec" aria-label="Search the wholesale list" className="h-10 w-full rounded-lg border border-line bg-white pr-3 pl-9 text-sm outline-none focus:border-brand-700" />
            </label>
            <button className="h-10 rounded-lg bg-brand-900 px-4 text-sm font-semibold text-on-brand hover:bg-brand-800">Search</button>
          </form>
        </div>

        {/* category chips, then brands */}
        <nav aria-label="Categories" className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          <Chip href={wholesaleHref(s, { category: undefined, brand: undefined, page: undefined })} active={!s.category}>
            All <span className="text-xs opacity-70">{all}</span>
          </Chip>
          {list.categories.map((c) => (
            <Chip key={c.slug} href={wholesaleHref(s, { category: c.slug, brand: undefined, page: undefined })} active={s.category === c.slug}>
              {c.name} <span className="text-xs opacity-70">{c.count}</span>
            </Chip>
          ))}
        </nav>
        {list.brands.length > 1 && (
          <nav aria-label="Brands" className="-mx-3 flex items-center gap-1.5 overflow-x-auto px-3 pb-1 text-sm sm:mx-0 sm:flex-wrap sm:px-0">
            <span className="shrink-0 text-xs font-medium text-muted-ink">Brand:</span>
            {list.brands.map((b) => {
              const on = s.brand?.toLowerCase() === b.name.toLowerCase();
              return (
                <Link
                  key={b.name}
                  href={wholesaleHref(s, { brand: on ? undefined : b.name, page: undefined })}
                  className={cn("shrink-0 rounded-md px-2 py-1 text-[0.8125rem] transition-colors", on ? "bg-surface font-semibold text-brand-900" : "text-ink hover:bg-surface-soft")}
                >
                  {b.name} <span className="text-xs text-muted-ink">{b.count}</span>
                </Link>
              );
            })}
          </nav>
        )}

        <div aria-busy={busy} className={cn("transition-opacity duration-150", busy && "pointer-events-none opacity-50")}>
          {list.rows.length ? (
            <WholesaleTable rows={list.rows} />
          ) : (
            <div className="grid justify-items-center gap-2 rounded-lg border border-dashed border-line px-4 py-10 text-center">
              <PackageCheck className="size-8 text-brand-700" />
              <p className="font-semibold">{s.q || s.brand ? "Nothing matches that search right now" : "Today's list is being updated"}</p>
              <p className="max-w-md text-sm text-muted-ink">Our stock moves fast. Tell us the models and quantities you need and we will source them for you.</p>
              <a href={quoteLink({ product: s.q || "Wholesale sourcing" })} data-gate={s.q || ""} className="mt-1 inline-flex h-10 items-center rounded-lg bg-brand-900 px-4 text-sm font-semibold text-on-brand">
                Ask for a price
              </a>
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
          <p className="text-xs text-muted-ink">{list.total ? `${(page - 1) * list.pageSize + 1}–${Math.min(page * list.pageSize, list.total)} of ${list.total} products` : ""}</p>
          <Pagination page={page} pages={pages} href={(n) => wholesaleHref(s, { page: String(n) })} label="Wholesale list pages" />
        </div>
      </div>
    </section>
  );
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors",
        active ? "border-brand-900 bg-brand-900 font-semibold text-on-brand" : "border-line bg-panel text-ink hover:border-brand-900",
      )}
    >
      {children}
    </Link>
  );
}

/**
 * The list as a table on wide screens and stacked rows on phones. Every row and its "Get price" link carry data-gate,
 * so PriceGate opens the popup for that product; the price is a fixed blurred placeholder, never a real number.
 */
function WholesaleTable({ rows }: { rows: SiteWholesaleRow[] }) {
  return (
    <div className="-mx-3 overflow-hidden border-y border-line sm:mx-0 sm:rounded-lg sm:border">
      <table className="w-full border-collapse text-left text-[0.9375rem]">
        <thead className="hidden bg-surface-soft text-[0.8125rem] text-muted-ink md:table-header-group">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">Product</th>
            <th scope="col" className="hidden px-4 py-2.5 font-semibold lg:table-cell">Specs</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Stock</th>
            <th scope="col" className="hidden px-4 py-2.5 font-semibold xl:table-cell">Updated</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">Trade price</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => {
            const name = label(r);
            return (
              <tr key={r.id} data-gate={name} className="grid cursor-pointer grid-cols-[1fr_auto] gap-x-3 gap-y-1 px-3 py-3 transition-colors hover:bg-surface-soft md:table-row md:p-0">
                <td className="min-w-0 md:px-4 md:py-3">
                  <span className="text-xs font-semibold tracking-wide text-brand-700 uppercase">
                    {r.brand} · {r.category}
                  </span>
                  <a href={quoteLink({ product: name })} data-gate={name} className="block text-base font-semibold text-ink hover:text-brand-900">
                    {r.model}
                  </a>
                  {r.partNumber && <span className="block text-[0.8125rem] text-muted-ink">{r.partNumber}</span>}
                  {r.specs && <span className="mt-0.5 block text-[0.8125rem] text-muted-ink lg:hidden">{r.specs}</span>}
                </td>
                <td className="hidden max-w-sm px-4 py-3 text-[0.8125rem] text-muted-ink lg:table-cell">{r.specs}</td>
                <td className="col-start-1 row-start-2 md:px-4 md:py-3">
                  <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", r.availability === "ready" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>
                    <span className={cn("size-1.5 rounded-full", r.availability === "ready" ? "bg-emerald-500" : "bg-amber-500")} />
                    {r.availability === "ready" ? "Ready stock" : "On order"}
                  </span>
                </td>
                <td suppressHydrationWarning className="hidden px-4 py-3 text-[0.8125rem] whitespace-nowrap text-muted-ink xl:table-cell">
                  {ago(r.updatedAt)}
                </td>
                <td className="col-start-2 row-span-2 row-start-1 self-center text-right md:px-4 md:py-3">
                  <span className="flex flex-col items-end gap-1">
                    <span aria-hidden className="pointer-events-none font-heading text-lg font-bold text-ink blur-[5px] select-none">
                      AED 0,000
                    </span>
                    <span className="sr-only">Price on request</span>
                    <a href={quoteLink({ product: name })} data-gate={name} className="inline-flex items-center gap-1 rounded-md bg-brand-900 px-2.5 py-1 text-[0.8125rem] font-semibold whitespace-nowrap text-on-brand hover:bg-brand-800">
                      <Lock className="size-3" /> Get price
                    </a>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
