import { canAny, type Access } from "@/lib/auth/session";
import type { HomeView } from "@/components/home/view-switch";

export type HomeKind = "company" | "sales" | "money" | "store";

/** Whether this person sells: the owner's "Mine" view only makes sense then. */
export const sells = (a: Pick<Access, "rights">) => canAny(a as Access, "invoices.see", "quotes.see", "leads.see");

/**
 * Which home a person gets, from the ready role behind their role (a company's own role follows the one it was
 * copied from). The owner and admins choose between the company and their own day.
 */
export function homeKind(a: Pick<Access, "role" | "rights">, view: HomeView): HomeKind {
  switch (a.role.key) {
    case "owner":
    case "admin":
      return view === "mine" && sells(a) ? "sales" : "company";
    case "sales":
      return "sales";
    case "accountant":
      return "money";
    default:
      return "store";
  }
}
