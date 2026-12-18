/** The ready roles, on their own so the sign-in cookie code does not pull the whole product description in. */
export const ROLE_KEYS = ["owner", "admin", "accountant", "sales", "store"] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];
export const isRoleKey = (k: string): k is RoleKey => (ROLE_KEYS as readonly string[]).includes(k);
/** Roles whose people may be limited to their own sales records (users.data_scope); all other roles see every record. */
export const SCOPED_ROLES: readonly RoleKey[] = ["sales"];
export const seesEverything = (role: RoleKey, scope: "own" | "all"): boolean => !SCOPED_ROLES.includes(role) || scope === "all";
/** The owner and admins run the company: they see every record and change the settings. */
export const isAdmin = (role: string | null | undefined): boolean => role === "owner" || role === "admin";
