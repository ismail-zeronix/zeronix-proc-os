import Link from "next/link";
import type { SiteNavLink } from "@/lib/contract";
import { MARKETS, marketHref } from "@/lib/export-markets";
import { BRAND_SEO } from "@/lib/seo-brands";

/**
 * Above the home page footer (owner 2026-11-29): the searches we want to be found for, as one run of links separated
 * by "|" (category, brand, wholesale and export phrasings, each to the page that answers it), then a dotted rule and
 * every country we ship to as a chip, all to /export. Text links, so search engines follow them; kept to a few lines.
 */

type K = { label: string; href: string };

const NETWORK_BRANDS = ["Ubiquiti", "MikroTik", "Grandstream", "Ruijie"];
const SELLER = ["Supplier in UAE", "Wholesaler in Dubai", "Dealer in Dubai", "Reseller in UAE"];

function keywords(categories: SiteNavLink[], collections: { slug: string; name: string }[]): K[] {
  const out: K[] = [
    // the collections in search (Website › Collections) first: each answers one buyer's question
    ...collections.slice(0, 6).map((c) => ({ label: c.name, href: `/collections/${c.slug}` })),
    { label: "Best IT Bulk Supplier in UAE", href: "/wholesale" },
    { label: "Wholesale Laptops in Dubai", href: "/wholesale?category=laptop" },
    { label: "IT Exporter from Dubai to Africa", href: "/export" },
    { label: "Corporate IT Procurement in UAE", href: "/quote" },
  ];
  // categories: "Business laptops Supplier in UAE", "Workstations Wholesaler in Dubai", ...
  categories
    .filter((c) => !/gaming|video|conferenc|room|camera|speaker|display|panel|byod|kit/i.test(c.name))
    .slice(0, 5)
    .forEach((c, i) => out.push({ label: `${c.name} ${SELLER[i % SELLER.length]}`, href: `/products/${c.slug}` }));
  // brand + category pages: "HP Z workstations Dealer in Dubai", "Lenovo ThinkPad laptops Supplier in UAE", ...
  let n = 0;
  for (const slug of ["hp", "dell", "lenovo"]) {
    for (const [cat, info] of Object.entries(BRAND_SEO[slug]?.categories ?? {}).slice(0, 2)) {
      out.push({ label: `${info.heading} ${SELLER[n++ % SELLER.length]}`, href: `/brands/${slug}/${cat}` });
    }
  }
  // networking brands sold wholesale
  NETWORK_BRANDS.forEach((b, i) => out.push({ label: `${b} ${i % 2 ? "Wholesaler in Dubai" : "Supplier in UAE"}`, href: `/wholesale?q=${encodeURIComponent(b)}` }));
  // export markets with the most search interest
  MARKETS.filter((x) => x.focus).slice(0, 5).forEach((x, i) => out.push({ label: `${["Laptop Exporter to", "IT Supplier to", "Networking Supplier to"][i % 3]} ${x.name}`, href: marketHref(x.slug) }));
  return out;
}

export function KeywordLinks({ categories, collections = [] }: { categories: SiteNavLink[]; collections?: { slug: string; name: string }[] }) {
  const list = keywords(categories, collections);
  return (
    <section aria-label="Popular searches" className="container-site mt-1.5 sm:mt-3">
      <div className="-mx-3 bg-panel px-3 py-4 sm:mx-0 sm:rounded-xl sm:px-5 sm:py-5">
        <h2 className="text-sm font-semibold text-ink">Popular searches</h2>
        <p className="mt-2 text-xs leading-6 text-muted-ink sm:text-[0.8125rem] sm:leading-7">
          {list.map((k, i) => (
            <span key={k.href + k.label}>
              <Link href={k.href} className="transition-colors hover:text-brand-900 hover:underline">
                {k.label}
              </Link>
              {i < list.length - 1 && <span aria-hidden className="px-2 text-line">|</span>}
            </span>
          ))}
        </p>

        <hr className="my-4 border-t border-dotted border-muted-ink/40" />

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">We ship across Africa and the Middle East</h2>
          <Link href="/export" className="text-xs font-semibold text-brand-900 hover:underline">
            How export orders work
          </Link>
        </div>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {MARKETS.map((x) => (
            <li key={x.slug}>
              <Link
                href={marketHref(x.slug)}
                className="inline-flex h-7 items-center rounded-full border border-line bg-surface-soft px-2.5 text-xs text-ink transition-colors hover:border-brand-900 hover:bg-brand-900 hover:text-on-brand"
              >
                {x.name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
