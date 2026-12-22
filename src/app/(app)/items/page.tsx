import { Plus } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { ItemBulkActions } from "./bulk-actions";
import { ImportLink } from "@/components/import-link";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { Segmented } from "@/components/segmented";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requirePage } from "@/lib/access/guard";
import { can, seesCosts } from "@/lib/auth/session";
import { importKinds } from "@/lib/import-center/load";
import { unitLabel } from "@/lib/item-units";
import { itemsHave } from "@/lib/items";
import { listCategories, listItems, twinsOf, type ItemRow } from "@/lib/items-data";
import { ItemsToCheck } from "./to-check";
import { ItemSheetView } from "@/components/items/item-sheet";
import { sheetHref } from "@/lib/sheet-href";
import { matching, pageOf, readList, sortRows, param } from "@/lib/list-params";

import { CategoriesPopover, ItemDialog, ItemRowMenu, type CategoryOption, type ItemDraft } from "./item-ui";
import { companyMoney } from "@/lib/org";

export const metadata = { title: "Items" };

const VIEWS: readonly { key: string; label: string; match: (i: ItemRow) => boolean; stock?: boolean; edit?: boolean }[] = [
  { key: "all", label: "Active", match: (i: ItemRow) => i.isActive },
  { key: "goods", label: "Goods", match: (i: ItemRow) => i.isActive && i.kind === "goods" },
  { key: "stock", label: "Stock tracked", match: (i: ItemRow) => i.isActive && i.trackStock, stock: true },
  { key: "services", label: "Services", match: (i: ItemRow) => i.isActive && i.kind === "service" },
  { key: "off", label: "Off", match: (i: ItemRow) => !i.isActive },
  // made on a document by someone who does not look after the items: is it a twin of another?
  { key: "check", label: "To check", match: (i: ItemRow) => i.isActive && !i.checkedAt, edit: true },
];

const draftOf = (i: ItemRow): ItemDraft => ({
  id: i.id,
  sku: i.sku,
  name: i.name,
  description: i.description,
  categoryId: i.categoryId,
  brand: i.brand,
  partNumber: i.partNumber,
  barcode: i.barcode,
  unit: i.unit,
  units: i.units,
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
 * Items: what the company sells and buys again and again, goods and services. Pick them on document lines instead of
 * typing. What is in stock shows when the company keeps stock.
 */
export default async function ItemsPage({ searchParams: asked }: PageProps<"/items">) {
  const access = await requirePage("items.see");
  const { money } = await companyMoney();
  const searchParams = await asked;
  const have = itemsHave(access.features);
  const prices = can(access, "prices.see");
  const card = can(access, "stock.see");
  const edit = can(access, "items.edit");
  const remove = can(access, "items.cancel");
  const catParam = Number(param(searchParams.cat));
  const [all, cats] = await Promise.all([listItems(), listCategories()]);
  const wanted = param(searchParams.view);
  // "To check" shows only while there is something to check (or it is open)
  const views = VIEWS.filter((x) => (have.stock || !x.stock) && (!x.edit || (edit && (wanted === x.key || all.some(x.match)))));
  const view = views.find((x) => x.key === wanted) ?? views[0];
  const toCheck = view.key === "check" ? all.filter(view.match) : [];
  const twins = toCheck.length ? await twinsOf(toCheck) : null;
  const categories: CategoryOption[] = cats.filter((c) => c.isActive).map((c) => ({ id: c.id, name: c.name, kind: c.kind, unit: c.unit, taxCode: c.taxCode, trackStock: c.trackStock, trackSerials: c.trackSerials, items: c.items }));
  const cat = categories.find((c) => c.id === catParam);
  const path = `/items`;
  const sheet = Number(param(searchParams.item)) || 0;
  const list = readList(searchParams, ["name", "sku", "price", "stock"], { sort: "name", dir: "asc" });
  const inView = all.filter((i) => view.match(i) && (!cat || i.categoryId === cat.id));
  const found = matching(inView, list.q, (i) => [i.name, i.sku, i.partNumber, i.aliases.join(" "), i.barcode, i.units.map((u) => u.barcode).join(" "), i.brand, i.categoryName, i.description]);
  const sorted = sortRows(found, { name: (i) => i.name.toLowerCase(), sku: (i) => i.sku.toLowerCase(), price: (i) => i.salePrice, stock: (i) => (i.trackStock ? i.onHand : null) }, list);
  const rows = pageOf(sorted, list);
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={path} sp={searchParams} list={list} align={align} />;
  const href = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    const next = { view: view.key === "all" ? undefined : view.key, cat: cat ? String(cat.id) : undefined, ...p };
    for (const [k, v] of Object.entries(next)) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `${path}?${s}` : path;
  };
  const costs = seesCosts(access);
  // prices and costs this person may not see never reach the browser
  const draftFor = (i: ItemRow): ItemDraft => ({ ...draftOf(i), ...(prices ? {} : { salePrice: null }), ...(costs ? {} : { purchasePrice: null }), units: i.units.map((u) => ({ ...u, ...(prices ? {} : { salePrice: null }), ...(costs ? {} : { purchasePrice: null }) })) });
  const newButton = can(access, "items.make") && (
    <ItemDialog
      categories={categories}
      have={have}
      costs={costs}
      prices={prices}
      defaultOpen={param(searchParams.new) === "1"}
      trigger={
        <Button size="sm">
          <Plus /> New item
        </Button>
      }
    />
  );

  return (
    <div className={LIST_PAGE}>
      <PageToolbar
        title="Items"
        meta={`${all.filter((i) => i.isActive).length} active${cat ? ` · ${cat.name}` : ""}`}
      >
        <Segmented items={views.map((x) => ({ href: href({ view: x.key === "all" ? undefined : x.key, page: undefined }), label: `${x.label} ${all.filter((i) => x.match(i)).length}`, title: x.label, active: view.key === x.key }))} />
        {categories.length > 0 && (
          <div className="flex flex-wrap gap-1">
            <Link href={href({ cat: undefined })} className={`rounded-md border px-2 py-0.5 text-xs ${!cat ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
              All
            </Link>
            {categories.map((c) => (
              <Link key={c.id} href={href({ cat: String(c.id) })} className={`rounded-md border px-2 py-0.5 text-xs ${cat?.id === c.id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
                {c.name}
              </Link>
            ))}
          </div>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <ListSearch placeholder="Code, barcode, name…" />
          {edit && <CategoriesPopover categories={categories} have={have} canDelete={remove} />}
          {importKinds(access).includes("items") && <ImportLink kind="items" />}
          {newButton}
        </div>
      </PageToolbar>
      {twins ? (
        <ItemsToCheck rows={toCheck.map((i) => ({ id: i.id, sku: i.sku, name: i.name, partNumber: i.partNumber, unit: i.unit, onHand: i.onHand, trackStock: i.trackStock, twins: twins.get(i.id) ?? [] }))} />
      ) : (
      <DataTable list="items"
        noun="item"
        total={found.length}
        acrossPages={false}
        selectable={edit}
        actions={<ItemBulkActions />}
        pager={<ListPager path={path} sp={searchParams} list={list} total={found.length} />}
        empty={
          all.length ? (
            "Nothing matches."
          ) : (
            <span className="grid justify-items-center gap-2">
              No items yet. Add them one by one, or import a CSV.
              {newButton}
            </span>
          )
        }
        columns={[
          { name: "Item", label: head("Item", "name") },
          { name: "SKU", label: head("SKU", "sku"), className: "hidden md:table-cell" },
          { label: "Category", className: "hidden lg:table-cell" },
          { label: "Brand · part no.", className: "hidden xl:table-cell" },
          ...(prices ? [{ name: "Price", label: head("Price", "price", "right"), className: "text-right" }] : []),
          ...(costs ? [{ label: "Cost", className: "hidden sm:table-cell text-right" }] : []),
          ...(have.stock ? [{ name: "In stock", label: head("In stock", "stock", "right"), className: "text-right" }] : []),
          ...(edit ? [{ label: <span className="sr-only">Actions</span>, className: "w-10" }] : []),
        ]}
        rows={rows.map((i) => ({
          id: i.id,
          // a click on the row opens the item's sheet beside the list
          href: sheetHref(path, searchParams, "item", i.id),
          card: (
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <ItemDialog item={draftFor(i)} categories={categories} have={have} costs={costs} prices={prices} canSave={edit} trigger={<button type="button" className="block max-w-full truncate text-left font-medium hover:underline">{i.name}</button>} />
                <div className="truncate text-xs text-muted-foreground">{[i.sku, i.categoryName, have.stock && i.trackStock ? `${i.onHand} ${i.unit} in stock` : ""].filter(Boolean).join(" · ")}</div>
              </div>
              {prices && <span className="text-sm tabular-nums">{i.salePrice != null ? money(i.salePrice) : "-"}</span>}
            </div>
          ),
          cells: [
            <div key="n" className="max-w-80 min-w-0">
              <ItemDialog item={draftFor(i)} categories={categories} have={have} costs={costs} prices={prices} canSave={edit} trigger={<button type="button" className="block max-w-full truncate text-left font-medium hover:underline">{i.name}</button>} />
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {!i.isActive && <Badge variant="outline">Off</Badge>}
                {i.kind === "service" && <span>Service</span>}
                {have.serials && i.trackSerials && <span>Serials</span>}
                {i.units.length > 0 && <span className="truncate">{i.units.map((u) => unitLabel(u, i.unit)).join(", ")}</span>}
                <span className="truncate md:hidden">{i.sku}</span>
              </div>
            </div>,
            <span key="s" className="font-mono text-xs">
              {i.sku}
            </span>,
            <span key="c" className="text-xs">
              {i.categoryName ?? "-"}
            </span>,
            <span key="b" className="text-xs">
              {[i.brand, i.partNumber].filter(Boolean).join(" · ") || "-"}
            </span>,
            ...(prices
              ? [
                  <span key="p" className="tabular-nums">
                    {i.salePrice != null ? money(i.salePrice) : "-"}
                    <span className="text-xs text-muted-foreground"> /{i.unit}</span>
                  </span>,
                ]
              : []),
            ...(costs
              ? [
                  <span key="k" className="text-xs tabular-nums">
                    {i.purchasePrice != null ? money(i.purchasePrice) : "-"}
                  </span>,
                ]
              : []),
            ...(have.stock
              ? [
                  <span key="q" className={`tabular-nums ${i.trackStock && i.reorderLevel != null && i.onHand < i.reorderLevel ? "text-warning-fg" : ""}`}>
                    {i.trackStock ? (
                      card ? (
                        <Link href={`/items/${i.id}`} className="hover:underline" title="Stock card">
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
            ...(edit ? [<ItemRowMenu key="m" id={i.id} name={i.name} active={i.isActive} canDelete={remove} />] : []),
          ],
        }))}
      />
      )}
      {sheet > 0 && <ItemSheetView access={access} itemId={sheet} closeHref={sheetHref(path, searchParams, "item")} />}
    </div>
  );
}
