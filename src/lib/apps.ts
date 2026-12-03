import {
  BookOpen,
  FolderKanban,
  FolderOpen,
  Globe,
  Handshake,
  ListChecks,
  Mail,
  Megaphone,
  MessageCircle,
  PackageSearch,
  Radar,
  Receipt,
  Settings,
  ShoppingCart,
  Target,
  Warehouse,
  type LucideIcon,
} from "lucide-react";
import { zeronixFeatures } from "@/lib/edition";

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
  /** CSS variable (see globals.css) used to colour the tile icon. */
  color: string;
  /** Every active user has it; not one of the apps an admin switches per user. */
  always?: boolean;
  /** Lives inside another app (no tile, not in the switcher) but is still switched on per user, e.g. Newsletter in Outreach. */
  inside?: string;
  /** Admins only: never offered per user, never opened by anyone else whatever their saved list says (Admin, Strategy). */
  adminOnly?: boolean;
  /** Zeronix's own app: not there at all in the SaaS install (lib/edition.ts). */
  zeronixOnly?: boolean;
}

/** Single source of truth for the portal's apps. Add an app = add a row here + a folder under src/app/(app)/. */
export const APPS = [
  {
    key: "procurement",
    label: "Procurement",
    href: "/procurement",
    icon: PackageSearch,
    blurb: "Compare supplier prices",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--series-1)",
  },
  {
    key: "crm",
    label: "CRM",
    href: "/crm",
    icon: Handshake,
    blurb: "Leads, deals, companies",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--series-3)",
  },
  {
    // owns customers (companies once a deal is won), quotes and sales orders; CRM owns leads and deals, Accounts the money
    key: "sales",
    label: "Sales",
    href: "/sales",
    icon: ShoppingCart,
    blurb: "Customers, quotes, orders",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--series-6)",
  },
  {
    key: "projects",
    label: "Projects",
    href: "/projects",
    icon: FolderKanban,
    blurb: "Proposals, site work, handover",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--app-projects)",
  },
  {
    key: "tasks",
    label: "Tasks",
    href: "/tasks",
    icon: ListChecks,
    blurb: "What to do today",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--series-4)",
  },
  {
    // team chat and website visitors; for everyone (the chat button is on every page too)
    key: "chat",
    label: "Chat",
    href: "/chat",
    icon: MessageCircle,
    blurb: "Team and website chats",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--app-chat)",
    always: true,
  },
  {
    key: "mail",
    label: "Mail",
    href: "/mail",
    icon: Mail,
    blurb: "Read and write email",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--series-6)",
  },
  {
    key: "knowledge",
    label: "Knowledge",
    href: "/knowledge",
    icon: BookOpen,
    blurb: "Hardware guide and sales playbook",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--series-7)",
  },
  {
    key: "files",
    label: "Files",
    href: "/files",
    icon: FolderOpen,
    blurb: "Shared company documents",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--series-5)",
  },
  {
    key: "accounts",
    label: "Accounts",
    href: "/accounts",
    icon: Receipt,
    blurb: "Invoices, payments, bills, reports",
    // the money: admins, plus whoever the admin gives this app to (the accounts person)
    defaultFor: ["admin"],
    status: "live",
    color: "var(--series-2)",
  },
  {
    // traders only (lib/apps.ts appsForBusiness): items with stock on hand, adjustments and serial numbers
    key: "inventory",
    label: "Inventory",
    href: "/inventory",
    icon: Warehouse,
    blurb: "Items, stock on hand, serial numbers",
    defaultFor: ["admin"],
    status: "live",
    color: "var(--app-inventory)",
  },
  {
    // Outreach (Phase 5 of the sales routine): finding customers, cold calls, cold email and newsletters in one app.
    // The key stays "prospecting" so saved access lists and links keep working. Salesmen work their own prospects.
    key: "prospecting",
    label: "Outreach",
    href: "/prospecting",
    icon: Radar,
    blurb: "Find customers, cold calls, email and newsletters",
    defaultFor: ["admin", "sales"],
    status: "live",
    color: "var(--series-5)",
  },
  {
    // ready-made newsletters to pasted lists, sent from the Prospecting mailboxes with a working unsubscribe link
    key: "newsletter",
    label: "Newsletters",
    href: "/newsletter",
    icon: Megaphone,
    blurb: "Send newsletters to your lists (inside Outreach)",
    defaultFor: ["admin"],
    status: "live",
    color: "var(--series-4)",
    inside: "prospecting",
  },
  {
    // control panel of the public site zeronixtech.com (WEBSITE-PLAN.md): content, catalog, leads, analytics
    key: "website",
    label: "Website",
    href: "/website",
    icon: Globe,
    blurb: "zeronixtech.com content and analytics",
    defaultFor: ["admin"],
    status: "live",
    color: "var(--series-3)",
  },
  {
    // the founders' workspace: the Vision 2027 plan, its owners and progress (STRATEGY.md); admins only, never shown to staff
    key: "strategy",
    label: "Strategy",
    href: "/strategy",
    icon: Target,
    blurb: "Plan, owners and progress",
    defaultFor: ["admin"],
    status: "live",
    color: "var(--series-7)",
    adminOnly: true,
    zeronixOnly: true,
  },
  {
    key: "admin",
    label: "Admin",
    href: "/admin",
    icon: Settings,
    blurb: "Users, AI and settings",
    defaultFor: ["admin"],
    status: "live",
    color: "var(--series-8)",
  },
] as const satisfies readonly AppDef[];

export type AppKey = (typeof APPS)[number]["key"];

/** Apps whose access an admin can switch per user (admin-only apps are not offered to sales users). */
export const GRANTABLE_APPS = APPS.filter((a) => a.key !== "admin" && !("always" in a) && !("adminOnly" in a));

/** Admin-only apps: a sales user never gets them, even if their saved list names one. */
const ADMIN_ONLY = new Set<string>(["admin", ...APPS.filter((a) => "adminOnly" in a).map((a) => a.key)]);

/** Apps that exist on this install: Zeronix's own apps are not there in the SaaS. */
const onThisInstall = (a: AppDef) => !a.zeronixOnly || zeronixFeatures();

const KEYS = new Set<string>(APPS.map((a) => a.key));
export const isAppKey = (k: string): k is AppKey => KEYS.has(k);

export interface AccessUser {
  role: Role;
  /** null/undefined = use the role defaults; otherwise the admin's explicit list. */
  apps?: readonly string[] | null;
  /** A founder (users.is_founder) also opens Strategy, whatever their role and app list. */
  founder?: boolean | null;
}

/** Which apps the user may open. Admins always get everything; a founder also gets Strategy (Zeronix only). */
export function allowedApps(user: AccessUser): AppKey[] {
  const here = APPS.filter(onThisInstall);
  if (user.role === "admin") return here.map((a) => a.key);
  const founderApp = (a: AppDef) => !!user.founder && a.key === "strategy";
  if (user.apps) return here.filter((a) => founderApp(a) || (!ADMIN_ONLY.has(a.key) && ("always" in a || user.apps!.includes(a.key)))).map((a) => a.key);
  return here.filter((a) => founderApp(a) || (!ADMIN_ONLY.has(a.key) && (a.defaultFor as readonly Role[]).includes(user.role))).map((a) => a.key);
}

/** Stock is for traders: a service provider (or a company that has not said yet) has no Inventory app. */
export function appsForBusiness<K extends string>(apps: readonly K[], type: BusinessType | null | undefined): K[] {
  return type === "trader" ? [...apps] : apps.filter((a) => a !== "inventory");
}

/**
 * Apps to show as tiles / in the switcher: live ones the user may open, plus "coming soon" ones for admins only. When the
 * list passed in is the request's access (Access.apps), apps it leaves out stay hidden even for admins (e.g. Inventory
 * for a service provider).
 */
export function visibleApps(user: AccessUser): AppDef[] {
  const allowed = new Set<string>(allowedApps(user));
  const given = user.apps ? new Set<string>(user.apps) : null;
  return APPS.filter((a) => allowed.has(a.key) && (!given || given.has(a.key)) && !("inside" in a) && (a.status === "live" || user.role === "admin"));
}

export const canOpen =(user: AccessUser, key: AppKey) => allowedApps(user).includes(key);

export function appByKey(key: AppKey): AppDef {
  return APPS.find((a) => a.key === key)!;
}

/** The app a portal path belongs to (`/crm/deals/3` → Sales); undefined for Home and pages outside the apps. */
export function appOfPath(path: string): AppDef | undefined {
  return APPS.find((a) => path === a.href || path.startsWith(a.href + "/") || path.startsWith(a.href + "?"));
}
