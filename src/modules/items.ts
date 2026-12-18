import { Boxes, Package, ScanBarcode, SlidersHorizontal } from "lucide-react";
import { defineModule } from "./types";

export const items = defineModule({
  key: "items",
  label: "Items",
  icon: Package,
  features: [
    { key: "stock", label: "Stock", adds: "Quantities, average cost, counts and stock reports." },
    { key: "serials", label: "Serial numbers", adds: "A serial for each piece, with its full history.", needs: "stock" },
  ],
  areas: [
    { key: "items", label: "Items", verbs: ["see", "make", "edit", "cancel", "export"] },
    { key: "stock", label: "Stock", verbs: ["see", "export"], feature: "stock" },
    { key: "adjustments", label: "Stock counts and adjustments", verbs: ["make", "cancel"], feature: "stock" },
  ],
  pages: [
    { href: "/items", label: "All items", icon: Package, section: "Catalogue", group: "items", pos: 10, right: "items.see", words: "products services price list categories" },
    { href: "/stock", label: "Stock", icon: Boxes, section: "Stock", group: "items", pos: 20, right: "stock.see", feature: "stock", words: "inventory quantity on hand" },
    { href: "/adjustments", label: "Adjustments", icon: SlidersHorizontal, section: "Stock", group: "items", pos: 30, right: "stock.see", feature: "stock", words: "stock count write off" },
    { href: "/serials", label: "Serial numbers", icon: ScanBarcode, section: "Stock", group: "items", pos: 40, right: "stock.see", feature: "serials", words: "warranty" },
  ],
  create: [
    { key: "item", label: "Item", href: "/items?new=1", right: "items.make", pos: 70 },
    { key: "adjustment", label: "Stock count", href: "/adjustments/new", right: "adjustments.make", feature: "stock", pos: 80 },
  ],
  numbers: [
    { key: "item", label: "Item code", prefix: "ITM", year: "none", digits: 5, yearly: false },
    { key: "adjustment", label: "Stock adjustment", prefix: "SA", year: "yyyy", digits: 4, yearly: true, feature: "stock" },
  ],
});
