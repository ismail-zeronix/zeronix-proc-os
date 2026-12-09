import { eq } from "drizzle-orm";
import { decodeJwt } from "jose";

/** Runs `fn` with the signed-in test user as an admin for a moment: cancelling and voiding documents is for admins. */
export async function asAdmin<T>(cookie: string | undefined, fn: () => Promise<T>): Promise<T> {
  const { db, schema } = await import("@/db");
  const id = Number(decodeJwt(cookie ?? "").sub);
  const [u] = await db.select({ role: schema.users.role }).from(schema.users).where(eq(schema.users.id, id));
  await db.update(schema.users).set({ role: "admin" }).where(eq(schema.users.id, id));
  try {
    return await fn();
  } finally {
    await db.update(schema.users).set({ role: u.role }).where(eq(schema.users.id, id));
  }
}
