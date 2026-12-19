import { Archive, BookOpen, CalendarCheck, Landmark, ListTree, Percent, ScrollText, Wallet } from "lucide-react";
import { defineModule } from "./types";

export const accounting = defineModule({
  key: "accounting",
  label: "Accounting",
  icon: Landmark,
  areas: [
    { key: "bank", label: "Bank, cash and cheques", verbs: ["see", "make", "cancel"] },
    { key: "journals", label: "Journals", verbs: ["see", "make", "cancel"] },
    { key: "chart", label: "Chart of accounts", verbs: ["see", "edit"] },
    { key: "vat", label: "VAT return", verbs: ["see", "make"] },
    { key: "reports", label: "Reports", verbs: ["see", "export"] },
  ],
  rights: [{ key: "books.edit", label: "Set up the books", hint: "Financial year, lock date, opening balances, bank accounts and tax codes" }],
  pages: [
    { href: "/bank", label: "Bank and cash", icon: Wallet, group: "accounting", pos: 2, right: "bank.see", words: "transfer balance owner money drawings bank charges interest petty cash" },
    { href: "/cheques", label: "Cheques", icon: ScrollText, group: "accounting", pos: 4, right: "bank.see", badge: "chequesDue", words: "pdc post dated check deposit returned bounced" },
    { href: "/vat", label: "VAT", icon: Percent, group: "accounting", pos: 10, right: "vat.see", words: "tax return filing" },
    { href: "/month-end", label: "Month end", icon: CalendarCheck, group: "accounting", pos: 12, right: "books.edit", words: "close month lock period checklist books health reconcile" },
    { href: "/journals", label: "Journals", icon: BookOpen, group: "accounting", pos: 20, right: "journals.see", words: "journal entries manual" },
    { href: "/chart-of-accounts", label: "Chart of accounts", icon: ListTree, group: "accounting", pos: 30, right: "chart.see", words: "ledger accounts" },
    { href: "/closing-stock", label: "Closing stock", icon: Archive, group: "accounting", pos: 40, right: "books.edit", unless: "stock", words: "month end stock value" },
    { href: "/reports", label: "Reports", group: "reports", pos: 10, right: "reports.see", words: "profit and loss balance sheet aging" },
  ],
  create: [
    { key: "bank-move", label: "Bank transfer", href: "/bank?new=1", right: "bank.make", pos: 85 },
    { key: "journal", label: "Journal", href: "/journals/new", right: "journals.make", pos: 90 },
  ],
  numbers: [
    { key: "bank_move", label: "Bank and cash entry", prefix: "BT", year: "yyyy", digits: 4, yearly: true },
    { key: "journal", label: "Journal", prefix: "JV", year: "yyyy", digits: 4, yearly: true },
  ],
});
