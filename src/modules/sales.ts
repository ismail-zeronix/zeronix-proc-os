import { ClipboardList, FileText, HandCoins, ReceiptText, ShoppingBag, Users } from "lucide-react";
import { defineModule } from "./types";

export const sales = defineModule({
  key: "sales",
  label: "Sales",
  icon: ShoppingBag,
  features: [
    { key: "orders", label: "Sales orders", adds: "Confirm a quote as an order, then invoice it." },
    { key: "delivery", label: "Delivery notes", adds: "Deliver an order and print a delivery note.", needs: "orders" },
    { key: "margin", label: "Cost and margin", adds: "Your cost and profit on sales screens, for roles that may see them." },
  ],
  areas: [
    { key: "customers", label: "Customers", verbs: ["see", "make", "edit", "cancel", "export"] },
    { key: "quotes", label: "Quotes", verbs: ["see", "make", "edit", "cancel", "export"] },
    { key: "orders", label: "Orders", verbs: ["see", "make", "edit", "cancel", "export"], feature: "orders" },
    { key: "deliveries", label: "Delivery notes", verbs: ["make"], feature: "delivery" },
    { key: "invoices", label: "Invoices and credit notes", verbs: ["see", "make", "edit", "cancel", "export"] },
    { key: "receipts", label: "Payments in", verbs: ["see", "make", "cancel", "export"] },
  ],
  rights: [
    { key: "prices.see", label: "See selling prices" },
    { key: "margin.see", label: "See cost and margin", hint: "What goods cost you and what you earn on them", feature: "margin" },
  ],
  pages: [
    { href: "/customers", label: "Customers", icon: Users, section: "Customers", group: "sales", pos: 10, right: "customers.see", words: "clients companies" },
    { href: "/quotes", label: "Quotes", icon: FileText, section: "Selling", group: "sales", pos: 30, right: "quotes.see", words: "quotations offers" },
    { href: "/orders", label: "Orders", icon: ClipboardList, section: "Selling", group: "sales", pos: 40, right: "orders.see", feature: "orders", badge: "toInvoice", words: "sales orders delivery to invoice" },
    { href: "/invoices", label: "Invoices", icon: ReceiptText, section: "Selling", group: "sales", pos: 50, right: "invoices.see", badge: "overdue", also: ["/credit-notes"], words: "tax invoice credit notes unpaid late" },
    { href: "/payments-in", label: "Payments in", icon: HandCoins, section: "Money", group: "sales", pos: 60, right: "receipts.see", words: "receipts money received advances" },
  ],
  create: [
    { key: "quote", label: "Quote", href: "/quotes/new", right: "quotes.make", pos: 10 },
    { key: "invoice", label: "Invoice", href: "/invoices/new", right: "invoices.make", pos: 20 },
    { key: "receipt", label: "Payment in", href: "/payments-in/new", right: "receipts.make", pos: 30 },
    { key: "customer", label: "Customer", href: "/customers?new=1", right: "customers.make", pos: 60 },
  ],
  numbers: [
    { key: "quote", label: "Quote", prefix: "QT", year: "yyyy", digits: 4, yearly: true },
    { key: "order", label: "Sales order", prefix: "SO", year: "yyyy", digits: 4, yearly: true, feature: "orders" },
    { key: "delivery", label: "Delivery note", prefix: "DN", year: "yyyy", digits: 4, yearly: true, feature: "delivery" },
    { key: "invoice", label: "Invoice", prefix: "INV", year: "none", digits: 5, yearly: false, tax: true },
    { key: "credit_note", label: "Credit note", prefix: "CN", year: "none", digits: 5, yearly: false, tax: true },
    { key: "receipt", label: "Receipt", prefix: "RV", year: "yyyy", digits: 4, yearly: true },
    { key: "refund", label: "Refund of an advance", prefix: "RF", year: "yyyy", digits: 4, yearly: true },
  ],
});
