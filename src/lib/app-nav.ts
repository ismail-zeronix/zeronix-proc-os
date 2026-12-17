import { BarChart3, Boxes, Building2, ClipboardCheck, ClipboardList, FileMinus, FileText, FolderKanban, HandCoins, Inbox, Kanban, Landmark, LayoutDashboard, ListTree, MessagesSquare, NotebookPen, Package, Percent, Receipt, ReceiptText, ScanBarcode, SlidersHorizontal, TriangleAlert, Truck, Users, UsersRound, Wallet, type LucideIcon } from "lucide-react";
import type { AppKey } from "./apps";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Name of a number in the `badges` map handed to the sidebar. */
  badge?: string;
  /** Match only this exact path (for an app's overview page). */
  exact?: boolean;
  /** Other paths whose pages (`/sales/quotes/new`) belong to this item, so it stays lit there. */
  also?: string[];
}

export interface NavGroup {
  label: string;
  items: NavItem[];
  /** Shown only to users with this extra permission (see NavPerms). */
  need?: keyof NavPerms;
  /** A group of one obvious page needs no header above it. */
  hideLabel?: boolean;
}

/** Extra permissions inside an app that hide whole sidebar groups from the others. */
export interface NavPerms {
  /** The Accountant switch (Admin › Users): journals, chart of accounts, tax codes. */
  accountant?: boolean;
  /** Apps whose Settings this person may open (lib/settings/registry.ts): their sidebars show the Settings item. */
  settingsApps?: AppKey[];
}

/** The Setup group of an app whose settings live under /‹app›/settings (shown with NavPerms.settingsApps). */
const setup = (app: AppKey, label = "Settings"): NavGroup => ({ label: "Setup", need: "settingsApps", items: [{ href: `/${app}/settings`, label, icon: SlidersHorizontal }] });

/** Sidebar pages per app. Apps without an entry have no sidebar (single-page apps). */
export const APP_NAV: Partial<Record<AppKey, NavGroup[]>> = {
  chat: [
    {
      label: "Chat",
      items: [
        { href: "/chat", label: "Team chats", icon: MessagesSquare, exact: true, badge: "chatUnread" },
      ],
    },
  ],
  crm: [
    {
      label: "Work",
      items: [
        { href: "/crm", label: "Overview", icon: LayoutDashboard, exact: true },
        { href: "/crm/leads", label: "Leads", icon: Inbox, also: ["/crm/new"] },
        { href: "/crm/deals", label: "Deals", icon: Kanban },
      ],
    },
    {
      label: "People",
      items: [
        { href: "/crm/companies", label: "Companies", icon: Building2 },
        { href: "/crm/contacts", label: "Contacts", icon: Users },
      ],
    },
  ],
  projects: [
    {
      label: "Work",
      items: [
        { href: "/projects", label: "Overview", icon: LayoutDashboard, exact: true },
        { href: "/projects/list", label: "Projects", icon: FolderKanban, badge: "projOverdue" },
      ],
    },
    setup("projects"),
  ],
  sales: [
    {
      label: "Sales",
      items: [
        { href: "/sales", label: "Overview", icon: LayoutDashboard, exact: true },
        { href: "/sales/customers", label: "Customers", icon: UsersRound },
        { href: "/sales/quotes", label: "Quotes", icon: FileText, also: ["/sales/quotes/new"] },
        { href: "/sales/orders", label: "Sales orders", icon: ClipboardList },
        { href: "/sales/items", label: "Items", icon: Package },
      ],
    },
    setup("sales"),
  ],
  inventory: [
    {
      label: "Stock",
      items: [
        { href: "/inventory", label: "Overview", icon: LayoutDashboard, exact: true },
        { href: "/inventory/stock", label: "Stock on hand", icon: Boxes },
        { href: "/inventory/items", label: "Items", icon: Package },
        { href: "/inventory/adjustments", label: "Adjustments", icon: ClipboardCheck, also: ["/inventory/adjustments/new"] },
        { href: "/inventory/serials", label: "Serial numbers", icon: ScanBarcode },
      ],
    },
    setup("inventory"),
  ],
  accounts: [
    {
      label: "Overview",
      hideLabel: true,
      items: [{ href: "/accounts", label: "Overview", icon: LayoutDashboard, exact: true }],
    },
    {
      label: "Sales",
      items: [
        { href: "/accounts/customers", label: "Customers", icon: UsersRound },
        { href: "/accounts/items", label: "Items", icon: Package },
        { href: "/accounts/quotes", label: "Quotes", icon: FileText },
        { href: "/accounts/orders", label: "Sales orders", icon: ClipboardList },
        { href: "/accounts/to-invoice", label: "To invoice", icon: Landmark, badge: "toInvoice" },
        { href: "/accounts/invoices", label: "Invoices", icon: Receipt, badge: "overdue" },
        { href: "/accounts/credit-notes", label: "Credit notes", icon: FileMinus },
        { href: "/accounts/payments", label: "Payments received", icon: Wallet },
      ],
    },
    {
      label: "Purchases",
      items: [
        { href: "/accounts/suppliers", label: "Suppliers", icon: Truck },
        { href: "/accounts/bills", label: "Bills", icon: ReceiptText, badge: "billsDue" },
        { href: "/accounts/debit-notes", label: "Debit notes", icon: FileMinus },
        { href: "/accounts/expenses", label: "Expenses", icon: HandCoins },
        { href: "/accounts/payments-made", label: "Payments made", icon: Wallet },
      ],
    },
    {
      label: "Accounting",
      need: "accountant",
      items: [
        { href: "/accounts/vat", label: "VAT return", icon: Percent },
        { href: "/accounts/journals", label: "Journal entries", icon: NotebookPen },
        { href: "/accounts/chart", label: "Chart of accounts", icon: ListTree },
        { href: "/accounts/closing-stock", label: "Closing stock", icon: Boxes },
      ],
    },
    {
      label: "Reports",
      items: [{ href: "/accounts/reports", label: "Reports", icon: BarChart3 }],
    },
    { ...setup("accounts", "Accounts settings"), label: "Settings" },
  ],
  admin: [
    {
      label: "Team",
      items: [
        { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
        { href: "/admin/users", label: "Users", icon: Users },
      ],
    },
    {
      label: "System",
      items: [
        { href: "/admin/settings", label: "Settings", icon: SlidersHorizontal },
        { href: "/admin/errors", label: "Errors", icon: TriangleAlert },
      ],
    },
  ],
};

/**
 * The sidebar groups of an app, without the groups this user lacks the permission for.
 */
export function navFor(app: AppKey, perms: NavPerms = {}): NavGroup[] {
  return (APP_NAV[app] ?? [])
    .filter((g) => (g.need === "settingsApps" ? !!perms.settingsApps?.includes(app) : !g.need || perms[g.need]))
    .filter((g) => g.items.length > 0);
}

/** Hover text for a sidebar badge. */
export const BADGE_LABELS: Record<string, string> = {
  overdue: "invoices overdue",
  toInvoice: "sales orders waiting for an invoice",
  billsDue: "supplier bills due this week or overdue",
  // Projects
  projOverdue: "projects with an overdue task",
  // Chat
  chatUnread: "unread messages",
};

/** Pages offered in the Ctrl K "Go to" list, for the apps the user may open. */
export function searchPages(apps: readonly AppKey[], perms: NavPerms = {}) {
  return apps.flatMap((key) => navFor(key, perms).flatMap((g) => g.items.map((i) => ({ ...i, app: key }))));
}
