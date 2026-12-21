import { BarChart3, CalendarClock, ChartGantt, FolderOpen, House, Landmark, MessagesSquare, Package, Settings2, ShoppingBag, SquareCheckBig, Target, Truck, type LucideIcon } from "lucide-react";
import { CREATES, PAGES, type Create, type FeatureKey, type MenuPage, type Right } from "./index";
import type { MenuGroup } from "./types";

interface AppDef {
  key: MenuGroup;
  label: string;
  icon: LucideIcon;
  /** The colour pair, `--app-‹tint›` (theme-saas.css). */
  tint: string;
  /** Where the app opens, the best first; the first page this person may open wins, else its first page in menu order. */
  lands?: readonly string[];
  /** A name for when the app opens on a later page because the earlier ones are closed to this person ("Orders" for the store). */
  names?: Partial<Record<string, string>>;
}

/**
 * The apps, in order: one list for the menu and its tabs (modules/nav.ts), the phone menu and the search. An app shows only
 * when this person may open one of its pages (the pages come from the module files, src/modules/*), so a feature that
 * is off or a right that is missing hides it everywhere at once. A new app for another industry is one line here plus
 * its module file.
 */
export const APPS: readonly AppDef[] = [
  { key: "sales", label: "Sales", icon: ShoppingBag, tint: "sales", lands: ["/invoices", "/orders", "/quotes"], names: { "/orders": "Orders", "/quotes": "Quotes", "/customers": "Customers", "/payments-in": "Payments" } },
  { key: "deals", label: "CRM", icon: Target, tint: "crm" },
  { key: "purchases", label: "Purchases", icon: Truck, tint: "purchases", lands: ["/bills", "/expenses"] },
  { key: "items", label: "Items", icon: Package, tint: "inventory", lands: ["/stock", "/items"], names: { "/items": "Items" } },
  { key: "projects", label: "Projects", icon: ChartGantt, tint: "projects" },
  { key: "tasks", label: "Tasks", icon: SquareCheckBig, tint: "tasks" },
  { key: "files", label: "Files", icon: FolderOpen, tint: "files" },
  { key: "chat", label: "Team chat", icon: MessagesSquare, tint: "chat" },
  { key: "attendance", label: "Attendance", icon: CalendarClock, tint: "attendance" },
  { key: "accounting", label: "Accounting", icon: Landmark, tint: "accounts", lands: ["/bank", "/vat", "/journals"] },
  { key: "reports", label: "Reports", icon: BarChart3, tint: "reports" },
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
  toBill: "sold lines with no supplier bill",
  poLate: "purchase orders past their day",
  chequesDue: "cheques due at the bank",
  projOverdue: "projects with a late task",
  chatUnread: "unread messages",
};

export interface MenuPageLine {
  href: string;
  label: string;
  icon?: LucideIcon;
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
    return { href: p.href, label: p.label, icon: p.icon, also: p.also, badge: n || undefined, hint: n && p.badge ? `${n} ${BADGE_WORDS[p.badge] ?? ""}`.trim() : undefined };
  };
  return [
    { key: "home", label: "Home", icon: House, href: "/", exact: true },
    ...APPS.flatMap((g): MenuEntry[] => {
      const mine = pages.filter((p) => p.group === g.key).map(line);
      if (!mine.length) return [];
      const base = { key: g.key, icon: g.icon, tint: g.tint };
      if (mine.length === 1) return [{ ...base, ...mine[0], icon: g.icon, label: g.label }];
      const land = g.lands?.map((href) => mine.find((p) => p.href === href)).find(Boolean) ?? mine[0];
      const badge = mine.reduce((s, p) => s + (p.badge ?? 0), 0) || undefined;
      const hint = mine.flatMap((p) => (p.hint ? [p.hint] : [])).join(", ") || undefined;
      return [{ ...base, label: g.label, href: land.href, pages: mine, badge, hint }];
    }),
  ];
}

/** The name of an app for someone it opens on another page than usual ("Orders" for the store keeper, not "Sales"). */
export function landingLabel(e: MenuEntry): string {
  const def = APPS.find((a) => a.key === e.key);
  const first = def?.lands?.[0];
  return e.href && first && e.href !== first ? (def?.names?.[e.href] ?? e.label) : e.label;
}

/** Kept at the foot of the menu. */
export const settingsEntry = (h: Holds): MenuEntry[] => (h.rights.has("settings.see") || h.rights.has("people.see") ? [{ key: "settings", label: "Settings", icon: Settings2, href: "/settings", tint: "admin" }] : []);

/** What "+ New" offers this person. */
export const createsFor = (h: Holds): Create[] => CREATES.filter(allowed(h));

/** The second button of the phone bar: where this person works most. */
export function mainPageFor(h: Holds): { href: string; label: string; icon: LucideIcon } {
  const of = (href: string, label: string, icon: LucideIcon) => ({ href, label, icon });
  if (h.rights.has("invoices.see")) return of("/invoices", "Invoices", ShoppingBag);
  if (h.rights.has("stock.see")) return of("/stock", "Stock", Package);
  return of("/items", "Items", Package);
}
