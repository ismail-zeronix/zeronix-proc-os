import { Plus } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { Segmented } from "@/components/segmented";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Access } from "@/lib/auth/session";
import { categoryPath } from "@/lib/ict-catalog";
import { listBrands, listCategories, listItems, type ItemRow } from "@/lib/items-data";
import { matching, pageOf, readList, sortRows } from "@/lib/list-params";
import { money } from "@/lib/quotation";
import { param } from "@/lib/sales-base";
import { BrandsPanel, CategoriesPanel, FilterSelect, ImportItemsDialog, ItemDialog, ItemRowMenu, type CategoryOption, type ItemDraft } from "./item-ui";

const TABS = [
  { key: "items", label: "Items" },
  { key: "categories", label: "Categories" },
  { key: "brands", label: "Brands" },
] as const;

/** Where the list is opened from: the same items in Sales and Accounts. */
export type ItemsBase = "/sales" | "/accounts";

const TRADER_VIEWS = [
  { key: "all", label: "Active", match: (i: ItemRow) => i.isActive && !i.oneOff },
  { key: "goods", label: "Goods", match: (i: ItemRow) => i.isActive && !i.oneOff && i.kind === "goods" },
  { key: "stock", label: "Stock tracked", match: (i: ItemRow) => i.isActive && !i.oneOff && i.trackStock },
  { key: "services", label: "Services", match: (i: ItemRow) => i.isActive && !i.oneOff && i.kind === "service" },
  { key: "off", label: "Off", match: (i: ItemRow) => !i.isActive && !i.oneOff },
  // products typed on an invoice or bill: "Keep in Items" moves them to the normal list
  { key: "oneoff", label: "One-off", match: (i: ItemRow) => i.oneOff },
] as const;
const SERVICE_VIEWS = [TRADER_VIEWS[0], TRADER_VIEWS[4]] as const;

const draftOf = (i: ItemRow): ItemDraft => ({
  id: i.id,
  sku: i.sku,
  name: i.name,
  description: i.description,
  categoryId: i.categoryId,
  brand: i.brand,
  partNumber: i.partNumber,
  unit: i.unit,
  kind: i.kind,
  trackStock: i.trackStock,
  trackSerials: i.trackSerials,
  salePrice: i.salePrice,
  purchasePrice: i.purchasePrice,
  taxCode: i.taxCode,
  reorderLevel: i.reorderLevel,
  notes: i.notes,
  isActive: i.isActive,
});

/**
 * Items: what the company sells and buys again and again. Pick them on document lines instead of typing. A trader sees
 * goods with brand, part number and stock; a service provider a plain list of services and rates.
 */
export async function ItemsView({ access, base, searchParams }: { access: Access; base: ItemsBase; searchParams: Record<string, string | string[] | undefined> }) {
  const trader = access.trader;
  const VIEWS = trader ? TRADER_VIEWS : SERVICE_VIEWS;
  const view = VIEWS.find((x) => x.key === param(searchParams.view)) ?? VIEWS[0];
  const tab = TABS.find((t) => t.key === param(searchParams.tab))?.key ?? "items";
  const catParam = Number(param(searchParams.cat));
  const brandParam = (param(searchParams.brand) ?? "").toLowerCase();
  const [all, cats, brandRows] = await Promise.all([listItems(), listCategories(), listBrands()]);
  const allCategories: CategoryOption[] = cats.map((c) => ({ id: c.id, name: c.name, parentId: c.parentId, parentName: c.parentName, isActive: c.isActive, kind: c.kind, unit: c.unit, taxCode: c.taxCode, trackStock: c.trackStock, trackSerials: c.trackSerials, items: c.items }));
  const categories = allCategories.filter((c) => c.isActive);
  const brandNames = brandRows.filter((b) => b.isActive).map((b) => b.name);
  const cat = allCategories.find((c) => c.id === catParam);
  const brand = brandParam ? (brandRows.find((b) => b.name.toLowerCase() === brandParam)?.name ?? param(searchParams.brand) ?? "") : "";
  const path = `${base}/items`;
  const list = readList(searchParams, ["name", "sku", "price", "stock"], { sort: "name", dir: "asc" });
  // a top category also shows the items of its sub-categories
  const inCat = (i: ItemRow) => !cat || i.categoryId === cat.id || (!cat.parentId && i.categoryParentId === cat.id);
  const inView = all.filter((i) => view.match(i) && inCat(i) && (!brand || i.brand.toLowerCase() === brand.toLowerCase()));
  const pathOf = (i: ItemRow) => (i.categoryName ? categoryPath(i.categoryName, i.categoryParentName) : null);
  const found = matching(inView, list.q, (i) => [i.name, i.sku, i.partNumber, i.brand, pathOf(i), i.description]);
  const sorted = sortRows(found, { name: (i) => i.name.toLowerCase(), sku: (i) => i.sku.toLowerCase(), price: (i) => i.salePrice, stock: (i) => (i.trackStock ? i.onHand : null) }, list);
  const rows = pageOf(sorted, list);
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={path} sp={searchParams} list={list} align={align} />;
  const href = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    const next = { view: view.key === "all" ? undefined : view.key, cat: cat ? String(cat.id) : undefined, brand: brand || undefined, ...p };
    for (const [k, v] of Object.entries(next)) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `${path}?${s}` : path;
  };
  const business = access.businessType;
  const costs = access.finance;
  const noun = trader ? "item" : "service";
  const newButton = (
    <ItemDialog
      categories={categories}
      brands={brandNames}
      business={business}
      finance={costs}
      trigger={
        <Button size="sm">
          <Plus /> {trader ? "New item" : "New service"}
        </Button>
      }
    />
  );

  const tabHref = (key: string) => (key === "items" ? path : `${path}?tab=${key}`);
  const tabs = (
    <Segmented items={TABS.map((t) => ({ href: tabHref(t.key), label: t.key === "items" && !trader ? "Services" : t.label, title: t.label, active: tab === t.key }))} />
  );
  if (tab !== "items")
    return (
      <div className="grid gap-3">
        <PageToolbar title={trader ? "Items" : "Services"} meta={tab === "categories" ? "Top categories and their sub-categories" : "The brands items are picked from"}>
          {tabs}
        </PageToolbar>
        {tab === "categories" ? (
          <CategoriesPanel categories={allCategories} business={business} />
        ) : (
          <BrandsPanel brands={brandRows.map((b) => ({ id: b.id, name: b.name, isActive: b.isActive, items: b.items }))} trader={trader} />
        )}
      </div>
    );

  const catOptions = [
    { value: "", label: "All categories", href: href({ cat: undefined, page: undefined }) },
    ...categories
      .filter((c) => !c.parentId)
      .flatMap((t) => [t, ...categories.filter((c) => c.parentId === t.id)])
      .map((c) => ({ value: String(c.id), label: c.name, indent: !!c.parentId, href: href({ cat: String(c.id), page: undefined }) })),
  ];
  const brandOptions = [
    { value: "", label: "All brands", href: href({ brand: undefined, page: undefined }) },
    ...[...new Set([...brandNames, ...(brand ? [brand] : [])])].map((b) => ({ value: b.toLowerCase(), label: b, href: href({ brand: b, page: undefined }) })),
  ];

  return (
    <div className={LIST_PAGE}>
      <PageToolbar
        title={trader ? "Items" : "Services"}
        meta={`${all.filter(VIEWS[0].match).length} active${cat ? ` · ${categoryPath(cat.name, cat.parentName)}` : ""}${brand ? ` · ${brand}` : ""}${!business ? " · set what the company does in Admin › Settings" : ""}`}
      >
        {tabs}
      </PageToolbar>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented items={VIEWS.map((x) => ({ href: href({ view: x.key === "all" ? undefined : x.key, page: undefined }), label: `${x.label} ${all.filter((i) => x.match(i)).length}`, title: x.label, active: view.key === x.key }))} />
        {categories.length > 0 && <FilterSelect id="items-cat" label="Category" value={cat ? String(cat.id) : ""} options={catOptions} />}
        {trader && brandOptions.length > 1 && <FilterSelect id="items-brand" label="Brand" value={brand.toLowerCase()} options={brandOptions} />}
        <div className="ml-auto flex items-center gap-1.5">
          <ListSearch placeholder={trader ? "SKU, part number, name…" : "Search services…"} />
          <ImportItemsDialog />
          {newButton}
        </div>
      </div>
      <DataTable
        noun={noun}
        total={found.length}
        acrossPages={false}
        selectable={false}
        pager={<ListPager path={path} sp={searchParams} list={list} total={found.length} />}
        empty={
          all.length ? (
            "Nothing matches."
          ) : (
            <span className="grid justify-items-center gap-2">
              {trader ? "No items yet. Add them one by one, or import a CSV." : "No services yet. Add the services you sell and their rates."}
              {newButton}
            </span>
          )
        }
        columns={[
          { label: head(trader ? "Item" : "Service", "name") },
          { label: head("SKU", "sku"), className: "hidden md:table-cell" },
          { label: "Category", className: "hidden lg:table-cell" },
          ...(trader ? [{ label: "Brand · part no.", className: "hidden xl:table-cell" }] : []),
          { label: head(trader ? "Price" : "Rate", "price", "right"), className: "text-right" },
          ...(costs ? [{ label: "Cost", className: "hidden sm:table-cell text-right" }] : []),
          ...(trader ? [{ label: head("In stock", "stock", "right"), className: "text-right" }] : []),
          { label: <span className="sr-only">Actions</span>, className: "w-10" },
        ]}
        rows={rows.map((i) => ({
          id: i.id,
          card: (
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <ItemDialog item={draftOf(i)} categories={categories} brands={brandNames} business={business} finance={costs} trigger={<button type="button" className="block truncate text-left font-medium hover:underline">{i.name}</button>} />
                <div className="truncate text-xs text-muted-foreground">{[i.sku, pathOf(i), i.trackStock ? `${i.onHand} ${i.unit} in stock` : ""].filter(Boolean).join(" · ")}</div>
              </div>
              <span className="text-sm tabular-nums">{i.salePrice != null ? money(i.salePrice) : "-"}</span>
            </div>
          ),
          cells: [
            <div key="n" className="max-w-80 min-w-0">
              <ItemDialog item={draftOf(i)} categories={categories} brands={brandNames} business={business} finance={costs} trigger={<button type="button" className="block max-w-full truncate text-left font-medium hover:underline">{i.name}</button>} />
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {!i.isActive && <Badge variant="outline">Off</Badge>}
                {i.kind === "service" && trader && <span>Service</span>}
                {i.trackSerials && <span>Serials</span>}
                <span className="truncate md:hidden">{i.sku}</span>
              </div>
            </div>,
            <span key="s" className="font-mono text-xs">
              {i.sku}
            </span>,
            <span key="c" className="text-xs">
              {pathOf(i) ?? "-"}
            </span>,
            ...(trader
              ? [
                  <span key="b" className="text-xs">
                    {[i.brand, i.partNumber].filter(Boolean).join(" · ") || "-"}
                  </span>,
                ]
              : []),
            <span key="p" className="tabular-nums">
              {i.salePrice != null ? money(i.salePrice) : "-"}
              <span className="text-xs text-muted-foreground"> /{i.unit}</span>
            </span>,
            ...(costs
              ? [
                  <span key="k" className="text-xs tabular-nums">
                    {i.purchasePrice != null ? money(i.purchasePrice) : "-"}
                  </span>,
                ]
              : []),
            ...(trader
              ? [
                  <span key="q" className={`tabular-nums ${i.trackStock && i.reorderLevel != null && i.onHand < i.reorderLevel ? "text-amber-600 dark:text-amber-400" : ""}`}>
                    {i.trackStock ? (
                      base === "/accounts" ? (
                        <Link href={`/accounts/stock/items/${i.id}`} className="hover:underline" title="Stock card">
                          {i.onHand}
                        </Link>
                      ) : (
                        `${i.onHand}`
                      )
                    ) : (
                      "-"
                    )}
                  </span>,
                ]
              : []),
            <ItemRowMenu key="m" id={i.id} name={i.name} active={i.isActive} oneOff={i.oneOff} />,
          ],
        }))}
      />
    </div>
  );
}
