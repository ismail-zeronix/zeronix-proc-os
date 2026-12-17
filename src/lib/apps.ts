import {
  Boxes,
  ChartGantt,
  Folders,
  Landmark,
  MessagesSquare,
  Settings2,
  ShoppingBag,
  SquareCheckBig,
  Target,
  type LucideIcon,
} from "lucide-react";

export type Role = "admin" | "sales";

/** What the company does (organizations.business_type): a trader sells goods (with stock), a service provider services. */
export type BusinessType = "trader" | "services";
export const BUSINESS_TYPES: readonly { key: BusinessType; label: string; hint: string }[] = [
  { key: "trader", label: "Trader", hint: "We sell goods (and may sell services too): items with stock, serial numbers and the Inventory app" },
  { key: "services", label: "Service provider", hint: "We sell services: a simple list of services and rates, no stock" },
];
export const businessTypeLabel = (k: string | null | undefined) => BUSINESS_TYPES.find((b) => b.key === k)?.label ?? "Not set";

export interface AppDef {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** One line shown under the name on the home tile. */
  blurb: string;
  /** Roles that get this app when the admin has not picked a custom list for the user. */
  defaultFor: readonly Role[];
  /** "soon" apps have no pages yet: shown greyed, to admins only. */
  status: "live" | "soon";
  /** The app's colour, `var(--app-<key>)` (theme-saas.css); `--app-<key>-tint` is its tile. */
  color: string;
  /** Every active user has it; not one of the apps an admin switches per user. */
  always?: boolean;
}

/** Single source of truth for the portal's apps. Add an app = add a row here + a folder under src/app/(app)/. */
export const APPS = [
  {
    key: "crm",
    label: "CRM",
    href: "/crm",
    icon: Target,
    blurb: "Leads, deals, companies",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--app-crm)",
  },
  {
    // owns customers (companies once a deal is won), quotes and sales orders; CRM owns leads and deals, Accounts the money
    key: "sales",
    label: "Sales",
    href: "/sales",
    icon: ShoppingBag,
    blurb: "Customers, quotes, orders",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--app-sales)",
  },
  {
    key: "projects",
    label: "Projects",
    href: "/projects",
    icon: ChartGantt,
    blurb: "Proposals, site work, handover",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--app-projects)",
  },
  {
    key: "tasks",
    label: "Tasks",
    href: "/tasks",
    icon: SquareCheckBig,
    blurb: "What to do today",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--app-tasks)",
  },
  {
    // team chat; for everyone (the chat button is on every page too)
    key: "chat",
    label: "Chat",
    href: "/chat",
    icon: MessagesSquare,
    blurb: "Team chats",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--app-chat)",
    always: true,
  },
  {
    key: "files",
    label: "Files",
    href: "/files",
    icon: Folders,
    blurb: "Shared company documents",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--app-files)",
  },
  {
    key: "accounts",
    label: "Accounts",
    href: "/accounts",
    icon: Landmark,
    blurb: "Invoices, payments, bills, reports",
    // the money: admins, plus whoever the admin gives this app to (the accounts person)
    defaultFor: ["admin"],
    status: "live",
    color: "var(--app-accounts)",
  },
  {
    // traders only (lib/apps.ts appsForBusiness): items with stock on hand, adjustments and serial numbers
    key: "inventory",
    label: "Inventory",
    href: "/inventory",
    icon: Boxes,
    blurb: "Items, stock on hand, serial numbers",
    defaultFor: ["admin"],
    status: "live",
    color: "var(--app-inventory)",
  },
  {
    key: "admin",
    label: "Admin",
    href: "/admin",
    icon: Settings2,
    blurb: "Users and settings",
    defaultFor: ["admin"],
    status: "live",
    color: "var(--app-admin)",
  },
] as const satisfies readonly AppDef[];

export type AppKey = (typeof APPS)[number]["key"];

/** Apps whose access an admin can switch per user (admin-only apps are not offered to sales users). */
export const GRANTABLE_APPS = APPS.filter((a) => a.key !== "admin" && !("always" in a));

const KEYS = new Set<string>(APPS.map((a) => a.key));
export const isAppKey = (k: string): k is AppKey => KEYS.has(k);

export interface AccessUser {
  role: Role;
  /** null/undefined = use the role defaults; otherwise the admin's explicit list. */
  apps?: readonly string[] | null;
}

/** Which apps the user may open. Admins always get everything. */
export function allowedApps(user: AccessUser): AppKey[] {
  if (user.role === "admin") return APPS.map((a) => a.key);
  if (user.apps) return APPS.filter((a) => a.key !== "admin" && ("always" in a || user.apps!.includes(a.key))).map((a) => a.key);
  return APPS.filter((a) => (a.defaultFor as readonly Role[]).includes(user.role)).map((a) => a.key);
}

/** Stock is for traders: a service provider (or a company that has not said yet) has no Inventory app. */
export function appsForBusiness<K extends string>(apps: readonly K[], type: BusinessType | null | undefined): K[] {
  return type === "trader" ? [...apps] : apps.filter((a) => a !== "inventory");
}

/**
 * The app tiles and menu entries to show. Pass the apps the person may open as loadAccess() resolved them (role,
 * their own list and the organisation's plan): an admin of a SaaS organisation sees only what its plan includes.
 * Live apps only, plus "coming soon" ones for admins.
 */
export function visibleApps(user: AccessUser): AppDef[] {
  const allowed = new Set<string>(user.apps ?? allowedApps(user));
  return APPS.filter((a) => allowed.has(a.key) && (a.status === "live" || user.role === "admin"));
}

export const canOpen =(user: AccessUser, key: AppKey) => allowedApps(user).includes(key);

export function appByKey(key: AppKey): AppDef {
  return APPS.find((a) => a.key === key)!;
}

/** The app a portal path belongs to (`/crm/deals/3` → Sales); undefined for Home and pages outside the apps. */
export function appOfPath(path: string): AppDef | undefined {
  return APPS.find((a) => path === a.href || path.startsWith(a.href + "/") || path.startsWith(a.href + "?"));
}

/**
 * The apps a company's plan may include (attendance is part of every account). Admin is not in the list: it always stays
 * for the company's admins.
 */
export const PLAN_APPS: AppKey[] = APPS.filter((a) => a.key !== "admin").map((a) => a.key);

/** Which of a person's apps their company's plan allows. `orgApps` is organizations.enabled_apps; null = every app. */
export function planApps(apps: AppKey[], orgApps: string[] | null): AppKey[] {
  return orgApps ? apps.filter((a) => a === "admin" || orgApps.includes(a)) : apps;
}
