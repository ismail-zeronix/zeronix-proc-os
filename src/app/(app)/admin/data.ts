import "server-only";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";

export function listUsers() {
  return db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      role: schema.users.role,
      isActive: schema.users.isActive,
      apps: schema.users.apps,
      dataScope: schema.users.dataScope,
      isAccountant: schema.users.isAccountant,
      jobTitle: schema.users.jobTitle,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .orderBy(asc(schema.users.name));
}
