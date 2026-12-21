/**
 * Items: what a company sells or buys again and again (schema.items). Rules in one place, no database here, so the
 * browser forms and the server actions agree. Goods can be tracked by quantity where the company keeps stock, and by
 * serial number where it switched those on.
 */
import type { FeatureKey } from "@/modules";

export type ItemKind = "goods" | "service";

export const ITEM_KINDS: readonly { key: ItemKind; label: string }[] = [
  { key: "goods", label: "Goods" },
  { key: "service", label: "Service" },
];

/** Units offered in the form; anything else typed in is kept as it is. */
export const GOODS_UNITS = ["pcs", "box", "set", "pack", "m", "roll", "lot"] as const;
export const SERVICE_UNITS = ["job", "hour", "day", "visit", "month", "year"] as const;
export const unitsFor = (kind: ItemKind): readonly string[] => (kind === "service" ? SERVICE_UNITS : GOODS_UNITS);
export const defaultUnit = (kind: ItemKind) => (kind === "service" ? "job" : "pcs");

/** A part number as it is matched: lower case, letters and digits only ("15FD-0130WM" → "15fd0130wm"). */
export const partNorm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Goods are sold on the "Sales, products" account, services on "Sales, services" (invoice_items.line_kind). */
export const lineKindOf = (kind: ItemKind): "product" | "service" => (kind === "service" ? "service" : "product");


export interface ItemFlags {
  kind: ItemKind;
  trackStock: boolean;
  trackSerials: boolean;
}

/** What the company can do with items, from its features. */
export interface ItemsHave {
  stock: boolean;
  serials: boolean;
}
export const itemsHave = (features: ReadonlySet<FeatureKey>): ItemsHave => ({ stock: features.has("stock"), serials: features.has("serials") });

/**
 * What an item may be, whatever the form sent: a service is never in stock, and serials need stock. While the company has
 * stock (or serials) switched off the form does not show the tick boxes, so an item it already has keeps its own: switching
 * the feature on again brings everything back.
 */
export function itemFlags(input: ItemFlags, have: ItemsHave, before?: ItemFlags): ItemFlags {
  const kind: ItemKind = input.kind === "service" ? "service" : "goods";
  const stock = kind === "goods" && (have.stock ? input.trackStock : (before?.trackStock ?? false));
  return { kind, trackStock: stock, trackSerials: stock && (have.serials ? input.trackSerials : (before?.trackSerials ?? false)) };
}

/** A category an industry template or the "Add starter categories" button offers. */
export interface StarterCategory {
  name: string;
  kind: ItemKind;
  trackStock?: boolean;
  trackSerials?: boolean;
  unit?: string;
}

/** Offered on an empty list, by what the company mostly sells. */
export const STARTER_CATEGORIES: Record<"goods" | "services", readonly StarterCategory[]> = {
  goods: [
    { name: "Laptops", kind: "goods", trackStock: true, trackSerials: true },
    { name: "Desktops", kind: "goods", trackStock: true, trackSerials: true },
    { name: "Monitors", kind: "goods", trackStock: true, trackSerials: true },
    { name: "Printers", kind: "goods", trackStock: true, trackSerials: true },
    { name: "Networking", kind: "goods", trackStock: true },
    { name: "Accessories", kind: "goods", trackStock: true },
    { name: "Software and licences", kind: "goods" },
    { name: "Services", kind: "service", unit: "job" },
  ],
  services: [
    { name: "Consulting", kind: "service", unit: "hour" },
    { name: "Installation", kind: "service", unit: "job" },
    { name: "Maintenance and AMC", kind: "service", unit: "year" },
    { name: "Support", kind: "service", unit: "month" },
    { name: "Training", kind: "service", unit: "day" },
  ],
};

/**
 * What the company calls the maker's code of a product (Settings › Items and stock): every trade has one under its own
 * name. It is kept in items.part_number and matched without spaces, dashes or case (partNorm).
 */
export const REF_LABELS = ["Part number", "Model", "Style code", "Article no.", "Catalogue no.", "Product code"] as const;
export const DEFAULT_REF_LABEL = "Product code";
