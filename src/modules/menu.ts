import { BarChart3, CalendarClock, ChartGantt, FolderOpen, House, Landmark, MessagesSquare, Package, Settings2, ShoppingBag, SquareCheckBig, Target, Truck, type LucideIcon } from "lucide-react";
import { CREATES, PAGES, type Create, type FeatureKey, type MenuPage, type Right } from "./index";
import type { MenuGroup } from "./types";

/** The badge sources of the home strip: what lib/home turns into the number on an app's corner. */
export type AppBadge = "overdue" | "follow" | "billsDue" | "low" | "vat" | "projOverdue" | "tasks" | "chatUnread" | "punch" | "setup";

interface AppDef {
  key: MenuGroup;
  label: string;
  icon: LucideIcon;
  /** The colour pair, `--app-‹tint›` (theme-saas.css). */
  tint: string;
  /** One line under its name in the apps launcher. */
  about: string;
  /** The number on its corner in the home strip. */
  badge?: AppBadge;
  /** Where the app opens, the best first; the first page this person may open wins, else its first page in menu order. */
  lands?: readonly string[];
  /** A name for when the app opens on a later page because the earlier ones are closed to this person ("Orders" for the store). */
  names?: Partial<Record<string, string>>;
}

/**
 * The apps, in order: one list for the menu's rail, the home strip, the phone menu and the search. An app shows only
 * when this person may open one of its pages (the pages come from the module files, src/modules/*), so a feature that
 * is off or a right that is missing hides it everywhere at once. A new app for another industry is one line here plus
 * its module file.
 */
export const APPS: readonly AppDef[] = [
  { key: "sales", about: "Customers, quotes, orders and invoices", label: "Sales", icon: ShoppingBag, tint: "sales", badge: "overdue", lands: ["/invoices", "/orders", "/quotes"], names: { "/orders": "Orders", "/quotes": "Quotes", "/customers": "Customers", "/payments-in": "Payments" } },
  { key: "deals", about: "Leads, follow-ups and the pipeline", label: "Deals", icon: Target, tint: "crm", badge: "follow" },
  { key: "purchases", about: "Suppliers, bills and expenses", label: "Purchases", icon: Truck, tint: "purchases", badge: "billsDue", lands: ["/bills", "/expenses"] },
  { key: "items", about: "Products, services and stock", label: "Items", icon: Package, tint: "inventory", badge: "low", lands: ["/stock", "/items"], names: { "/items": "Items" } },
  { key: "projects", about: "Jobs, milestones and proposals", label: "Projects", icon: ChartGantt, tint: "projects", badge: "projOverdue" },
  { key: "tasks", about: "To-dos for you and the team", label: "Tasks", icon: SquareCheckBig, tint: "tasks", badge: "tasks" },
  { key: "files", about: "Shared documents and folders", label: "Files", icon: FolderOpen, tint: "files" },
  { key: "chat", about: "Messages with the team", label: "Team chat", icon: MessagesSquare, tint: "chat", badge: "chatUnread" },
  { key: "attendance", about: "Punch in, hours and leave", label: "Attendance", icon: CalendarClock, tint: "attendance", badge: "punch" },
  { key: "accounting", about: "VAT, journals and the books", label: "Accounting", icon: Landmark, tint: "accounts", badge: "vat", lands: ["/vat", "/journals"] },
  { key: "reports", about: "Profit, balance sheet and more", label: "Reports", icon: BarChart3, tint: "reports" },
];

/** What a person has: handed to the browser as plain lists, and asked in both places the same way. */
export interface Holds {
  rights: ReadonlySet<Right>;
  features: ReadonlySet<FeatureKey>;
}

/** Numbers beside a page of the menu: how many invoices are late, messages are unread… */
export type Badges = Partial<Record<string, number>>;

/** Hover text of those numbers. */
export const BADGE_WORDS: Record<string, string> = {
  overdue: "late invoices",
  toInvoice: "orders waiting for an invoice",
  billsDue: "bills late or due this week",
  projOverdue: "projects with a late task",
  chatUnread: "unread messages",
};

export interface MenuPageLine {
  href: string;
  label: string;
  icon?: LucideIcon;
  /** The heading it stands under (PageDef.section). */
  section?: string;
  also?: readonly string[];
  badge?: number;
  hint?: string;
}

export interface MenuEntry {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Where it opens: its own page, or for an app with pages its landing page. */
  href?: string;
  also?: readonly string[];
  badge?: number;
  hint?: string;
  /** The pages of an app that has more than one for this person. */
  pages?: MenuPageLine[];
  /** Lit only on this very address (the home page, whose address starts every other one). */
  exact?: boolean;
  /** The colour pair of the app (`--app-‹tint›`); none for Home and the console's entries. */
  tint?: string;
  /** The home strip's badge source. */
  strip?: AppBadge;
  /** One line about the app, for the launcher. */
  about?: string;
}

const allowed = (h: Holds) => (x: { right: Right; feature?: FeatureKey; unless?: FeatureKey }) =>
  h.rights.has(x.right) && (!x.feature || h.features.has(x.feature)) && (!x.unless || !h.features.has(x.unless));

/** The pages this person may open, in menu order. */
export const pagesFor = (h: Holds): (MenuPage & { icon: LucideIcon; groupLabel: string })[] =>
  APPS.flatMap((g) =>
    PAGES.filter((p) => p.group === g.key && allowed(h)(p))
      .sort((a, b) => a.pos - b.pos)
      .map((p) => ({ ...p, icon: p.icon ?? g.icon, groupLabel: g.label })),
  );

/** The menu this person gets: Home, then each app they may open with its pages. An app with nothing in it is gone. */
export function menuFor(h: Holds, badges: Badges = {}): MenuEntry[] {
  const pages = pagesFor(h);
  const line = (p: MenuPage & { icon: LucideIcon }): MenuPageLine => {
    const n = p.badge ? badges[p.badge] : undefined;
    return { href: p.href, label: p.label, icon: p.icon, section: p.section, also: p.also, badge: n || undefined, hint: n && p.badge ? `${n} ${BADGE_WORDS[p.badge] ?? ""}`.trim() : undefined };
  };
  return [
    { key: "home", label: "Home", icon: House, href: "/", exact: true },
    ...APPS.flatMap((g): MenuEntry[] => {
      const mine = pages.filter((p) => p.group === g.key).map(line);
      if (!mine.length) return [];
      const base = { key: g.key, icon: g.icon, tint: g.tint, strip: g.badge, about: g.about };
      if (mine.length === 1) return [{ ...base, ...mine[0], icon: g.icon, label: g.label }];
      const land = g.lands?.map((href) => mine.find((p) => p.href === href)).find(Boolean) ?? mine[0];
      const badge = mine.reduce((s, p) => s + (p.badge ?? 0), 0) || undefined;
      const hint = mine.flatMap((p) => (p.hint ? [p.hint] : [])).join(", ") || undefined;
      return [{ ...base, label: g.label, href: land.href, pages: mine, badge, hint }];
    }),
  ];
}

/** The name an app's icon carries on the home strip: the page it opens, when that is not the app's usual first page. */
export function stripLabel(e: MenuEntry): string {
  const def = APPS.find((a) => a.key === e.key);
  const first = def?.lands?.[0];
  return e.href && first && e.href !== first ? (def?.names?.[e.href] ?? e.label) : e.label;
}

/** Kept at the foot of the menu. */
export const settingsEntry = (h: Holds): MenuEntry[] => (h.rights.has("settings.see") || h.rights.has("people.see") ? [{ key: "settings", label: "Settings", icon: Settings2, href: "/settings", tint: "admin", strip: "setup" }] : []);

/** What "+ New" offers this person. */
export const createsFor = (h: Holds): Create[] => CREATES.filter(allowed(h));

/** What "+" inside an app offers: the "+ New" entries of the modules whose pages make up that app. */
export function createsIn(h: Holds, app: string): Create[] {
  // by address, not module: Reports shares the accounting module but makes no journals
  const pages = PAGES.filter((p) => p.group === app);
  return createsFor(h).filter((c) => {
    const at = c.href.split("?")[0];
    return pages.some((p) => at === p.href || at.startsWith(`${p.href}/`));
  });
}

/** The app an address belongs to (`/invoices/12` → sales), for the menu and the recent list. */
export function appOf(entries: readonly MenuEntry[], path: string): MenuEntry | undefined {
  const hit = (h?: string) => !!h && h !== "/" && (path === h || path.startsWith(`${h}/`));
  return entries.find((e) => (e.pages ?? [e]).some((p) => [p.href, ...(p.also ?? [])].some(hit)));
}

/** The second button of the phone bar: where this person works most. */
export function mainPageFor(h: Holds): { href: string; label: string; icon: LucideIcon } {
  const of = (href: string, label: string, icon: LucideIcon) => ({ href, label, icon });
  if (h.rights.has("invoices.see")) return of("/invoices", "Invoices", ShoppingBag);
  if (h.rights.has("stock.see")) return of("/stock", "Stock", Package);
  return of("/items", "Items", Package);
}
