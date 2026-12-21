import { STARTER_CATEGORIES, type REF_LABELS, type StarterCategory } from "@/lib/items";
import type { ProjectSet } from "@/lib/project-templates";
import type { FeatureKey } from "@/modules";

/**
 * Industries a company picks when it is set up. An industry is only a starting template: it suggests the features to
 * switch on and the first item categories. After that the screens follow the company's features and settings, never the
 * industry's name, so nothing branches on it (organizations.industry is kept for reference).
 */
export interface IndustryTemplate {
  key: string;
  label: string;
  hint: string;
  /** Features it starts with, within what the platform allows; the rest start switched off. */
  features: FeatureKey[];
  categories: readonly StarterCategory[];
  /** Units it counts in besides the usual ones, put first in the company's own list. */
  units?: readonly string[];
  /** Which starter project types it gets (lib/project-templates.ts); the general ones when left out. */
  projects?: ProjectSet;
  /** What the trade calls the maker's code of a product (lib/items.ts REF_LABELS); "Product code" when left out. */
  refLabel?: (typeof REF_LABELS)[number];
}

const TRADE: FeatureKey[] = ["orders", "delivery", "margin", "po", "stock"];
const TEAM: FeatureKey[] = ["crm", "tasks", "files", "chat"];

export const INDUSTRIES = [
  {
    key: "it_trading",
    label: "IT and electronics trading",
    hint: "Laptops, networking, printers and their accessories, often with serial numbers",
    features: [...TRADE, "serials", ...TEAM],
    categories: STARTER_CATEGORIES.goods,
    projects: "it",
    refLabel: "Part number",
  },
  {
    key: "building_materials",
    refLabel: "Article no.",
    label: "Building materials",
    hint: "Cement, steel, blocks, paint and hardware, sold by the piece, bag, metre or ton",
    features: [...TRADE, ...TEAM],
    units: ["bag", "ton", "m2", "m3", "kg", "length", "sheet"],
    categories: [
      { name: "Cement and concrete", kind: "goods", trackStock: true, unit: "bag" },
      { name: "Blocks and bricks", kind: "goods", trackStock: true },
      { name: "Steel", kind: "goods", trackStock: true, unit: "ton" },
      { name: "Sand and aggregate", kind: "goods", trackStock: true, unit: "m3" },
      { name: "Timber and boards", kind: "goods", trackStock: true, unit: "sheet" },
      { name: "Paint and chemicals", kind: "goods", trackStock: true },
      { name: "Plumbing", kind: "goods", trackStock: true },
      { name: "Electrical", kind: "goods", trackStock: true },
      { name: "Tools and hardware", kind: "goods", trackStock: true },
      { name: "Delivery and handling", kind: "service", unit: "job" },
    ],
  },
  {
    key: "general_trading",
    label: "General trading",
    hint: "Buying and selling goods from stock",
    features: [...TRADE, ...TEAM],
    categories: [
      { name: "Products", kind: "goods", trackStock: true },
      { name: "Spare parts", kind: "goods", trackStock: true },
      { name: "Consumables", kind: "goods", trackStock: true },
      { name: "Delivery and handling", kind: "service", unit: "job" },
    ],
  },
  {
    key: "contracting",
    label: "Contracting and fit-out",
    hint: "Projects priced as a BOQ, with materials from stock and labour",
    features: [...TRADE, "projects", ...TEAM],
    categories: [
      { name: "Materials", kind: "goods", trackStock: true },
      { name: "Electrical", kind: "goods", trackStock: true },
      { name: "Fixtures and fittings", kind: "goods", trackStock: true },
      { name: "Labour", kind: "service", unit: "day" },
      { name: "Subcontract work", kind: "service", unit: "job" },
    ],
  },
  {
    key: "maintenance",
    label: "Maintenance and facility services",
    hint: "Call-outs, annual contracts and planned visits",
    features: ["orders", "margin", "projects", ...TEAM],
    categories: [
      { name: "Call-outs", kind: "service", unit: "visit" },
      { name: "Annual maintenance contracts", kind: "service", unit: "year" },
      { name: "Planned visits", kind: "service", unit: "visit" },
      { name: "Repairs", kind: "service", unit: "job" },
    ],
  },
  {
    key: "consulting",
    label: "Consulting and professional services",
    hint: "Advice, training and support, billed by the hour, day or month",
    features: ["orders", "margin", ...TEAM],
    categories: STARTER_CATEGORIES.services,
  },
  {
    key: "agency",
    label: "Agency (marketing, events, IT services)",
    hint: "Client projects, retainers and production work",
    features: ["orders", "margin", "projects", ...TEAM],
    categories: [
      { name: "Design", kind: "service", unit: "job" },
      { name: "Production", kind: "service", unit: "job" },
      { name: "Retainers", kind: "service", unit: "month" },
      { name: "Media and printing", kind: "service", unit: "job" },
    ],
  },
] as const satisfies readonly IndustryTemplate[];

export type IndustryKey = (typeof INDUSTRIES)[number]["key"];

export const INDUSTRY_KEYS = INDUSTRIES.map((i) => i.key) as IndustryKey[];

export function industryByKey(key: string | null | undefined): IndustryTemplate | undefined {
  return INDUSTRIES.find((i) => i.key === key);
}
