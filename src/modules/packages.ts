import { FEATURES, type FeatureKey } from "./index";

/** The first three packages, added once to an empty platform_packages table. The console changes them after that. */
export const FIRST_PACKAGES: { key: string; name: string; hint: string; price: number; features: FeatureKey[]; userLimit: number | null }[] = [
  { key: "basic", name: "Basic", hint: "Quotes, invoices, bills and full accounts", price: 19, features: [], userLimit: 3 },
  { key: "trade", name: "Trade", hint: "Adds orders, delivery notes, purchase orders, cost and stock", price: 39, features: ["orders", "delivery", "margin", "po", "stock", "serials"], userLimit: 10 },
  { key: "full", name: "Full", hint: "Adds leads, projects, tasks, files, chat and attendance", price: 69, features: FEATURES.map((f) => f.key), userLimit: null },
];
export const DEFAULT_PACKAGE = "trade";
