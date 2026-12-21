import type { LucideIcon } from "lucide-react";
import type { FeatureKey, Right } from "./index";
import { landingLabel, menuFor, type Badges, type Holds, type MenuEntry } from "./menu";

/**
 * The company's navigation (components/shell): the menu lists apps only, in two groups, and each app's pages are tabs
 * in the header, its Overview first. Drawn from the APPS list and the module pages (menuFor), so a missing right or a
 * switched-off feature hides an app or a tab everywhere at once.
 */

export interface NavTab {
  href: string;
  label: string;
  /** Lit only on this very address (an Overview that is also the start of its tabs' addresses). */
  exact?: boolean;
  also?: readonly string[];
  /** Open work on that page (late invoices, sold lines to bill), with what it counts. */
  badge?: number;
  hint?: string;
}

export interface NavApp {
  key: string;
  label: string;
  icon: LucideIcon;
  tint?: string;
  /** Where a click on the app goes: its Overview, or without one the page this person works on most. */
  href: string;
  badge?: number;
  hint?: string;
  /** Empty for an app of one page: the header shows only its name. */
  tabs: NavTab[];
}

export interface NavGroup {
  key: "main" | "business" | "team";
  label: string;
  apps: NavApp[];
}

/** Which group an app stands in. Team chat is not listed: it lives in the header. */
const GROUP: Record<string, "business" | "team"> = {
  sales: "business",
  deals: "business",
  purchases: "business",
  items: "business",
  accounting: "business",
  reports: "business",
  projects: "team",
  tasks: "team",
  files: "team",
  attendance: "team",
};

/** The Overview of an app, and the right that opens it (the figures behind it need that right). */
const OVERVIEW: Record<string, { href: string; right: Right; feature?: FeatureKey }> = {
  sales: { href: "/sales", right: "invoices.see" },
  purchases: { href: "/purchases", right: "bills.see" },
  items: { href: "/inventory", right: "stock.see", feature: "stock" },
  accounting: { href: "/accounting", right: "reports.see" },
};

/** Apps whose pages already were a line of tabs under one menu entry: the tabs are theirs. */
const INNER: Record<string, NavTab[]> = {
  deals: [
    { href: "/crm", label: "Overview", exact: true },
    { href: "/crm/leads", label: "Leads", also: ["/crm/new"] },
    { href: "/crm/deals", label: "Deals" },
    { href: "/contacts", label: "Contacts" },
    { href: "/crm/contacts", label: "People" },
  ],
  projects: [
    { href: "/projects", label: "Overview", exact: true },
    { href: "/projects/list", label: "Projects" },
  ],
};

/** Pages that belong to a tab without being listed (credit notes are a view of Invoices). */
const ALSO: Record<string, string[]> = { "/invoices": ["/credit-notes"], "/bills": ["/debit-notes"], "/customers": ["/contacts"], "/suppliers": ["/contacts"] };

function appOfEntry(e: MenuEntry, h: Holds): NavApp {
  const pages = e.pages ?? [{ href: e.href ?? "/", label: e.label, also: e.also }];
  let tabs: NavTab[] = INNER[e.key] ?? pages.map((p) => ({ href: p.href, label: p.label, also: [...(p.also ?? []), ...(ALSO[p.href] ?? [])], badge: "badge" in p ? p.badge : undefined, hint: "hint" in p ? p.hint : undefined }));
  const ov = OVERVIEW[e.key];
  const overview = !!ov && h.rights.has(ov.right) && (!ov.feature || h.features.has(ov.feature));
  // without an Overview the app opens on the page this person works on most: its tab comes first and names the app
  // ("Orders" for the store keeper, not "Sales")
  if (overview) tabs = [{ href: ov.href, label: "Overview", exact: true }, ...tabs];
  else if (!INNER[e.key]) tabs = [...tabs].sort((x, y) => Number(y.href === e.href) - Number(x.href === e.href));
  const label = e.key === "items" ? (h.features.has("stock") ? "Inventory" : "Items") : overview ? e.label : landingLabel(e);
  return { key: e.key, label, icon: e.icon, tint: e.tint, href: overview ? ov.href : (e.href ?? tabs[0].href), badge: e.badge, hint: e.hint, tabs: tabs.length > 1 ? tabs : [] };
}

/** The menu of this person: Home, then the business apps, then the team apps; an empty group is left out. */
export function navFor(h: Holds, badges: Badges = {}): NavGroup[] {
  const entries = menuFor(h, badges);
  const home = entries.find((e) => e.key === "home")!;
  const apps = entries.filter((e) => GROUP[e.key]).map((e) => appOfEntry(e, h));
  const groups: NavGroup[] = [
    { key: "main", label: "", apps: [{ key: "home", label: home.label, icon: home.icon, href: "/", tabs: [] }] },
    { key: "business", label: "Business", apps: apps.filter((a) => GROUP[a.key] === "business") },
    { key: "team", label: "Team", apps: apps.filter((a) => GROUP[a.key] === "team") },
  ];
  return groups.filter((g) => g.apps.length);
}

const under = (path: string, href: string) => href !== "/" && (path === href || path.startsWith(`${href}/`));

/** Whether a tab is the page at `path`. */
export const tabOn = (t: NavTab, path: string) => (t.exact ? path === t.href : under(path, t.href) || !!t.also?.some((a) => under(path, a)));

/** The app a page belongs to (`/invoices/12` → Sales), by the longest matching address; Home only on "/". */
export function navAppOf(groups: NavGroup[], path: string): NavApp | undefined {
  if (path === "/") return groups[0]?.apps[0];
  // the longest address wins; on a tie a tab's own address beats one it only borrows ("also")
  let best: { app: NavApp; len: number } | undefined;
  for (const g of groups)
    for (const a of g.apps)
      for (const t of a.tabs.length ? a.tabs : [{ href: a.href, label: a.label }]) {
        const hrefs = [t.href, ...("also" in t && t.also ? t.also : [])];
        for (const h of hrefs) {
          const len = h.length + (h === t.href ? 0.5 : 0);
          if ((path === h || under(path, h)) && (!best || len > best.len)) best = { app: a, len };
        }
      }
  return best?.app;
}
