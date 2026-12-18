import "server-only";
import { asc, eq, inArray, and } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Right } from "@/modules";
import { rightsOf } from "./resolve";
import { onFeatures } from "./plan";

/** Active people whose role allows at least one of these: who a deal, a quote or a customer can be given to. */
export async function peopleWhoCan(...rights: Right[]): Promise<{ id: number; name: string }[]> {
  const [rows, features] = await Promise.all([
    db
      .select({ id: schema.users.id, name: schema.users.name, role: schema.users.role, changes: schema.roles.changes })
      .from(schema.users)
      .leftJoin(schema.roles, eq(schema.roles.id, schema.users.roleId))
      .where(eq(schema.users.isActive, true))
      .orderBy(asc(schema.users.name)),
    onFeatures(),
  ]);
  return rows
    .filter((u) => {
      const has = rightsOf(u.role, u.changes, features);
      return rights.some((r) => has.has(r));
    })
    .map((u) => ({ id: u.id, name: u.name }));
}

/** May this person (by id, active) do one of these? For giving a record to somebody else. */
export async function personCan(userId: number, ...rights: Right[]): Promise<boolean> {
  return (await peopleWhoCan(...rights)).some((u) => u.id === userId);
}

/** The owner and the admins: who hears about the account itself, and about work that belongs to nobody. */
export function adminPeople() {
  return db
    .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email })
    .from(schema.users)
    .where(and(inArray(schema.users.role, ["owner", "admin"]), eq(schema.users.isActive, true)));
}
