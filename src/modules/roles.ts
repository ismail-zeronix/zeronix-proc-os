import { RIGHTS, type Right } from "./index";
import { SCOPED_ROLES, type RoleKey } from "./role-keys";

export { isAdmin, isRoleKey, ROLE_KEYS, seesEverything, type RoleKey } from "./role-keys";

/**
 * The ready roles every company has. A person has one. The owner can copy a role and change the copy (the `roles` table
 * keeps only what differs from the ready role it was copied from), so a right added later reaches copies too.
 */
export interface RoleDef {
  key: RoleKey;
  label: string;
  about: string;
  rights: ReadonlySet<Right>;
}

const ALL = RIGHTS.map((r) => r.key);
const only = (...rights: Right[]) => new Set(rights);
/** Every verb of these kinds of records. */
const full = (...areas: string[]) => ALL.filter((r) => areas.includes(r.slice(0, r.lastIndexOf("."))));

/** What everyone who works here has. */
const EVERYONE: Right[] = ["tasks.see", "tasks.make", "files.see", "files.make", "files.edit", "files.cancel", "chat.see", "attendance.see"];

export const ROLES: readonly RoleDef[] = [
  { key: "owner", label: "Owner", about: "Everything, and the plan itself", rights: new Set(ALL) },
  { key: "admin", label: "Admin", about: "Everything except the plan", rights: new Set(ALL.filter((r) => r !== "plan.manage")) },
  {
    key: "accountant",
    label: "Accountant",
    about: "Invoices, bills, the books and VAT",
    rights: only(
      ...full("customers", "quotes", "orders", "deliveries", "invoices", "receipts", "suppliers", "purchaseOrders", "bills", "expenses", "payouts", "items", "stock", "adjustments", "bank", "journals", "chart", "vat", "reports", "projects"),
      "leads.see",
      "prices.see",
      "margin.see",
      "books.edit",
      "settings.see",
      ...EVERYONE,
    ),
  },
  {
    key: "sales",
    label: "Sales",
    about: "Customers, quotes and invoices",
    rights: only(
      // deleting a customer stays with the owner and admins
      ...full("customers", "quotes", "orders", "deliveries", "leads").filter((r) => r !== "customers.cancel"),
      "invoices.see",
      "invoices.make",
      "invoices.edit",
      "receipts.see",
      "receipts.make",
      "items.see",
      "items.make",
      "items.edit",
      "stock.see",
      "projects.see",
      "projects.make",
      "projects.edit",
      "prices.see",
      ...EVERYONE,
    ),
  },
  {
    key: "store",
    label: "Store",
    about: "Deliveries, stock and counts",
    // the store sees what is coming, without prices (lib/auth/session.ts seesCosts)
    rights: only("customers.see", "orders.see", "deliveries.make", "purchaseOrders.see", "items.see", "stock.see", "stock.export", "adjustments.make", "adjustments.cancel", ...EVERYONE),
  },
];

const byKey = new Map<string, RoleDef>(ROLES.map((r) => [r.key, r]));
export const roleDef = (k: RoleKey): RoleDef => byKey.get(k)!;
export const roleLabel = (k: string): string => byKey.get(k)?.label ?? k;
/** The company decides whether people with this role see every sales record or only their own. */
export const isScoped = (k: RoleKey): boolean => SCOPED_ROLES.includes(k);
/** The roles the owner or an admin can give. There is one owner, who hands over in Plan and data. */
export const GIVEN_ROLES = ROLES.filter((r) => r.key !== "owner");
