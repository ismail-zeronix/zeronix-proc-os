import { Banknote, Building2, Receipt, Truck, Wallet } from "lucide-react";
import { defineModule } from "./types";

export const purchases = defineModule({
  key: "purchases",
  label: "Purchases",
  icon: Truck,
  areas: [
    { key: "suppliers", label: "Suppliers", verbs: ["see", "make", "edit", "export"] },
    { key: "bills", label: "Bills and debit notes", verbs: ["see", "make", "cancel", "export"] },
    { key: "expenses", label: "Expenses", verbs: ["see", "make", "cancel", "export"] },
    { key: "payouts", label: "Payments out", verbs: ["see", "make", "cancel", "export"] },
  ],
  pages: [
    { href: "/suppliers", label: "Suppliers", icon: Building2, section: "Suppliers", group: "purchases", pos: 10, right: "suppliers.see", words: "vendors" },
    { href: "/bills", label: "Bills", icon: Receipt, section: "Buying", group: "purchases", pos: 30, right: "bills.see", badge: "billsDue", also: ["/debit-notes"], words: "purchases supplier invoices debit notes" },
    { href: "/expenses", label: "Expenses", icon: Wallet, section: "Buying", group: "purchases", pos: 40, right: "expenses.see", words: "rent salaries costs" },
    { href: "/payments-out", label: "Payments out", icon: Banknote, section: "Money", group: "purchases", pos: 50, right: "payouts.see", words: "payments made vouchers money paid" },
  ],
  create: [
    { key: "bill", label: "Bill", href: "/bills/new", right: "bills.make", pos: 40 },
    { key: "expense", label: "Expense", href: "/expenses?new=1", right: "expenses.make", pos: 50 },
  ],
  numbers: [
    { key: "bill", label: "Bill", prefix: "BL", year: "yyyy", digits: 4, yearly: true },
    { key: "debit_note", label: "Debit note", prefix: "DBN", year: "yyyy", digits: 4, yearly: true },
    { key: "payout", label: "Payment", prefix: "PV", year: "yyyy", digits: 4, yearly: true },
  ],
});
