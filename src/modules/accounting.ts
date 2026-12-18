import { Archive, BookOpen, Landmark, ListTree, Percent } from "lucide-react";
import { defineModule } from "./types";

export const accounting = defineModule({
  key: "accounting",
  label: "Accounting",
  icon: Landmark,
  areas: [
    { key: "journals", label: "Journals", verbs: ["see", "make", "cancel"] },
    { key: "chart", label: "Chart of accounts", verbs: ["see", "edit"] },
    { key: "vat", label: "VAT return", verbs: ["see", "make"] },
    { key: "reports", label: "Reports", verbs: ["see", "export"] },
  ],
  rights: [{ key: "books.edit", label: "Set up the books", hint: "Financial year, lock date, opening balances, bank accounts and tax codes" }],
  pages: [
    { href: "/vat", label: "VAT return", icon: Percent, section: "Tax", group: "accounting", pos: 10, right: "vat.see", words: "tax return filing" },
    { href: "/journals", label: "Journals", icon: BookOpen, section: "Books", group: "accounting", pos: 20, right: "journals.see", words: "journal entries manual" },
    { href: "/chart-of-accounts", label: "Chart of accounts", icon: ListTree, section: "Books", group: "accounting", pos: 30, right: "chart.see", words: "ledger accounts" },
    { href: "/closing-stock", label: "Closing stock", icon: Archive, section: "Books", group: "accounting", pos: 40, right: "books.edit", unless: "stock", words: "month end stock value" },
    { href: "/reports", label: "Reports", group: "reports", pos: 10, right: "reports.see", words: "profit and loss balance sheet aging" },
  ],
  create: [{ key: "journal", label: "Journal", href: "/journals/new", right: "journals.make", pos: 90 }],
  numbers: [{ key: "journal", label: "Journal", prefix: "JV", year: "yyyy", digits: 4, yearly: true }],
});
