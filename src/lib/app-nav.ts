import { BookOpen, Activity, Link2, Swords, ScanSearch, TrendingUp, Plug, KeyRound, CircleHelp, ListChecks, LayoutTemplate, Megaphone, Percent, ShoppingCart, BadgeCheck, Boxes, FileMinus, Factory, Newspaper, Tags, Ban, BarChart3, ClipboardCheck, ListOrdered, Send, Database, Target, Upload, Globe, Inbox, MessagesSquare, Landmark, ListTree, NotebookPen, TriangleAlert, FolderKanban, Bot, Building2, ClipboardList, FileText, HandCoins, Banknote, History, Kanban, LayoutDashboard, Receipt, ReceiptText, Search, SlidersHorizontal, Sparkles, Truck, Users, UsersRound, Wallet, type LucideIcon, PhoneCall, Package, ScanBarcode, Images, ShoppingBasket, Layers, Star, Telescope, Binoculars } from "lucide-react";
import type { AppKey } from "./apps";
import { siteInPath } from "./website/seo-projects-core";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Name of a number in the `badges` map handed to the sidebar. */
  badge?: string;
  /** Match only this exact path (for an app's overview page). */
  exact?: boolean;
  /** Shown only to users with this extra permission (see NavPerms). */
  need?: keyof NavPerms;
  /** Other paths whose pages (`/procurement/import/3`) belong to this item, so it stays lit there. */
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
  /** The company sells goods: the Stock pages in Accounts. */
  trader?: boolean;
  /** The old month-end stock value screen: only while item stock has not started. */
  closingStock?: boolean;
  /** An admin: approves change requests to saved Accounts documents. */
  admin?: boolean;
  /** Sees everyone's sales data (admins and "All data" users): the CRM Team page. */
  seesAll?: boolean;
  /** Outreach for admins and "All data" users: overview, campaigns, newsletters, setup (lib/prospecting/access.ts). */
  outreachFull?: boolean;
  /** SEO: the project whose pages the menu shows where the address names none (the only project, or nothing). */
  seoSite?: string;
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
        { href: "/chat/website", label: "Website chats", icon: Globe, badge: "webWaiting" },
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
    {
      label: "Team",
      need: "seesAll",
      items: [
        { href: "/crm/activity", label: "Activity", icon: Activity },
        { href: "/crm/team", label: "Team", icon: UsersRound },
      ],
    },
    setup("crm"),
  ],
  website: [
    {
      label: "Website",
      items: [
        { href: "/website", label: "Overview", icon: LayoutDashboard, exact: true },
        { href: "/website/content", label: "Content", icon: Newspaper },
        // dated offer pages built from sections (/offers/slug): Christmas, White Friday, National Day…
        { href: "/website/campaigns", label: "Campaigns", icon: Megaphone },
      ],
    },
    {
      // what visitors send in: pricing requests, web orders, carts left behind
      label: "Sales",
      items: [
        { href: "/website/leads", label: "Leads", icon: Inbox, badge: "leads" },
        { href: "/website/orders", label: "Orders", icon: ShoppingCart, badge: "orders" },
        { href: "/website/carts", label: "Abandoned carts", icon: ShoppingBasket, badge: "carts" },
        { href: "/website/customers", label: "Customers", icon: UsersRound },
        // verified-buyer product reviews (approved by an admin) and the private service ratings
        { href: "/website/reviews", label: "Reviews", icon: Star, badge: "reviews" },
      ],
    },
    {
      label: "Catalog",
      items: [
        { href: "/website/products", label: "Products", icon: Boxes },
        { href: "/website/categories", label: "Categories", icon: Tags },
        { href: "/website/brands", label: "Brands", icon: BadgeCheck },
        { href: "/website/industries", label: "Industries", icon: Factory },
        // reusable product sets with their own page (/collections/slug), for search and campaign pages
        { href: "/website/collections", label: "Collections", icon: Layers },
      ],
    },
    {
      label: "Setup",
      items: [
        // was "Pages": it only ever edited the home page and the header/footer links
        { href: "/website/pages", label: "Home page", icon: LayoutTemplate },
        { href: "/website/settings", label: "Settings", icon: SlidersHorizontal },
      ],
    },
    {
      // the pictures and logos used in posts live in Admin › Media library (admin-only); a shortcut for admins here
      label: "Admin",
      need: "admin",
      hideLabel: true,
      items: [{ href: "/admin/media", label: "Media library", icon: Images }],
    },
  ],
  // SEO: one project per website. "[site]" is the project in the address (navFor fills it in), so a menu click never
  // changes website
  seo: [
    {
      label: "Project",
      hideLabel: true,
      items: [{ href: "/seo/[site]", label: "Overview", icon: LayoutDashboard, exact: true }],
    },
    {
      label: "Search",
      items: [
        { href: "/seo/[site]/google", label: "Google search", icon: Search },
        { href: "/seo/[site]/rankings", label: "Rankings", icon: TrendingUp },
        { href: "/seo/[site]/research", label: "Keyword research", icon: Telescope },
        { href: "/seo/[site]/keywords", label: "Keywords", icon: KeyRound },
      ],
    },
    {
      label: "Links and rivals",
      items: [
        { href: "/seo/[site]/backlinks", label: "Backlinks", icon: Link2 },
        { href: "/seo/[site]/lookup", label: "Look up a site", icon: Binoculars },
        { href: "/seo/[site]/competitors", label: "Competitors", icon: Swords },
      ],
    },
    {
      label: "Site and AI",
      items: [
        { href: "/seo/[site]/site-check", label: "Site check", icon: ScanSearch },
        { href: "/seo/[site]/ai-answers", label: "AI answers", icon: Bot },
      ],
    },
    {
      label: "Help",
      items: [{ href: "/seo/[site]/guide", label: "Guide", icon: BookOpen }],
    },
    {
      label: "Setup",
      need: "admin",
      items: [
        { href: "/seo/[site]/settings", label: "Project settings", icon: SlidersHorizontal },
        { href: "/seo/settings", label: "Connections", icon: Plug },
      ],
    },
  ],
  // Outreach (Prospecting with Newsletter inside, Phase 5): salesmen get Work; the rest is for admins and "All data" users
  prospecting: [
    {
      label: "Overview",
      need: "outreachFull",
      hideLabel: true,
      items: [{ href: "/prospecting", label: "Overview", icon: LayoutDashboard, exact: true }],
    },
    {
      label: "Work",
      items: [
        { href: "/prospecting/prospects", label: "Prospects", icon: Building2, also: ["/prospecting/import"] },
        { href: "/prospecting/calls", label: "Call mode", icon: PhoneCall },
        { href: "/prospecting/replies", label: "Replies", icon: Inbox, badge: "replies" },
      ],
    },
    {
      label: "Email",
      need: "outreachFull",
      items: [{ href: "/prospecting/campaigns", label: "Campaigns", icon: Send, badge: "review", also: ["/prospecting/review", "/prospecting/sequences", "/newsletter"] }],
    },
    {
      label: "Setup",
      need: "outreachFull",
      items: [
        { href: "/prospecting/settings", label: "Settings", icon: SlidersHorizontal, also: ["/prospecting/sources", "/prospecting/segments", "/prospecting/do-not-contact"] },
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
  procurement: [
    {
      label: "Procurement",
      hideLabel: true,
      items: [
        { href: "/procurement", label: "Search", icon: Search, exact: true, also: ["/procurement/products"] },
        { href: "/procurement/inbox", label: "Inbox", icon: Inbox, badge: "inbox" },
        { href: "/procurement/suppliers", label: "Suppliers", icon: Truck },
        { href: "/procurement/price-lists", label: "Received", icon: History, also: ["/procurement/import"] },
      ],
    },
    setup("procurement"),
  ],
  sales: [
    {
      label: "Sales",
      items: [
        { href: "/sales", label: "Overview", icon: LayoutDashboard, exact: true },
        { href: "/sales/customers", label: "Customers", icon: UsersRound },
        { href: "/sales/quotes", label: "Quotes", icon: FileText, also: ["/sales/quotes/new"] },
        { href: "/sales/orders", label: "Sales orders", icon: ClipboardList },
        { href: "/sales/purchase-orders", label: "Purchase orders", icon: ShoppingBasket },
        { href: "/sales/items", label: "Items", icon: Package },
      ],
    },
    setup("sales"),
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
        { href: "/accounts/projects", label: "Projects", icon: FolderKanban },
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
        { href: "/accounts/purchase-orders", label: "Purchase orders", icon: ShoppingBasket },
        { href: "/accounts/bills", label: "Bills", icon: ReceiptText, badge: "billsDue" },
        { href: "/accounts/no-cost", label: "Sold without a cost", icon: ListChecks, badge: "noCost" },
        { href: "/accounts/debit-notes", label: "Debit notes", icon: FileMinus },
        { href: "/accounts/expenses", label: "Expenses", icon: HandCoins },
        { href: "/accounts/payments-made", label: "Payments made", icon: Wallet },
      ],
    },
    {
      label: "Stock",
      need: "trader",
      items: [
        { href: "/accounts/stock", label: "Stock on hand", icon: Boxes, exact: true, also: ["/accounts/stock/items"] },
        { href: "/accounts/stock/adjustments", label: "Adjustments", icon: ClipboardCheck },
        { href: "/accounts/stock/serials", label: "Serial numbers", icon: ScanBarcode },
      ],
    },
    {
      label: "Accounting",
      need: "accountant",
      items: [
        { href: "/accounts/vat", label: "VAT return", icon: Percent },
        { href: "/accounts/journals", label: "Journal entries", icon: NotebookPen },
        { href: "/accounts/chart", label: "Chart of accounts", icon: ListTree },
        { href: "/accounts/closing-stock", label: "Closing stock", icon: Boxes, need: "closingStock" },
      ],
    },
    {
      label: "People",
      need: "accountant",
      items: [{ href: "/accounts/payroll", label: "Payroll", icon: Banknote }],
    },
    {
      label: "Approvals",
      need: "admin",
      items: [{ href: "/accounts/change-requests", label: "Change requests", icon: ClipboardCheck, badge: "changeRequests" }],
    },
    {
      label: "Reports",
      items: [{ href: "/accounts/reports", label: "Reports", icon: BarChart3 }],
    },
    { ...setup("accounts", "Accounts settings"), label: "Settings" },
  ],
  // the founders' workspace (founders only, Zeronix only), kept small on purpose: STRATEGY.md
  strategy: [
    {
      label: "Strategy",
      items: [
        { href: "/strategy", label: "Plans", icon: Target, exact: true, also: ["/strategy/plans", "/strategy/import"] },
        { href: "/strategy/tasks", label: "My tasks", icon: ListChecks },
        { href: "/strategy/pulse", label: "Pulse", icon: Activity },
        { href: "/strategy/settings", label: "Settings", icon: SlidersHorizontal },
        { href: "/strategy/help", label: "How it works", icon: CircleHelp },
      ],
    },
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
        { href: "/admin/feeds", label: "Supplier feeds", icon: Bot },
        { href: "/admin/media", label: "Media library", icon: Images },
        { href: "/admin/settings", label: "Settings", icon: SlidersHorizontal },
        { href: "/admin/claude", label: "Claude", icon: Sparkles },
        { href: "/admin/errors", label: "Errors", icon: TriangleAlert },
      ],
    },
  ],
};

/**
 * The sidebar groups of an app, without the groups this user lacks the permission for. `pathname` is the page being shown:
 * the SEO app's links stay inside the project it names, and links to a project are left out where there is none.
 */
export function navFor(app: AppKey, perms: NavPerms = {}, pathname = ""): NavGroup[] {
  const groups = (APP_NAV[app] ?? [])
    .filter((g) => (g.need === "settingsApps" ? !!perms.settingsApps?.includes(app) : !g.need || perms[g.need]))
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.need || perms[i.need]) }));
  if (app !== "seo") return groups;
  const site = siteInPath(pathname) ?? perms.seoSite;
  return groups.map((g) => ({ ...g, items: g.items.flatMap((i) => (site ? [{ ...i, href: i.href.replace("[site]", site) }] : i.href.includes("[site]") ? [] : [i])) })).filter((g) => g.items.length);
}

/** Hover text for a sidebar badge. */
export const BADGE_LABELS: Record<string, string> = {
  carts: "abandoned carts with an email, not reminded yet",
  reviews: "buyer reviews waiting for an admin",
  review: "waiting for review",
  replies: "replies waiting for someone",
  alerts: "new this week",
  inbox: "supplier messages waiting for a check",
  overdue: "invoices overdue",
  toInvoice: "sales orders waiting for an invoice",
  noCost: "invoices waiting for a supplier bill",
  billsDue: "supplier bills due this week or overdue",
  // Projects
  projOverdue: "projects with an overdue task",
  // Chat
  chatUnread: "unread messages",
  webWaiting: "website visitors waiting or unread",
};

/** Pages offered in the Ctrl K "Go to" list, for the apps the user may open. */
export function searchPages(apps: readonly AppKey[], perms: NavPerms = {}, pathname = "") {
  return apps.flatMap((key) => navFor(key, perms, pathname).flatMap((g) => g.items.map((i) => ({ ...i, app: key }))));
}
