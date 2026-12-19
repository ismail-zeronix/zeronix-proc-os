import "server-only";
import { eq } from "drizzle-orm";
import { cache } from "react";
import { db, schema } from "@/db";

/** Has an accountant checked the country's tax rules (console › Countries)? Until then the VAT return says to have it checked. */
export const countryChecked = cache(async (code: string): Promise<boolean> => {
  const C = schema.platformCountries;
  const [r] = await db.select({ on: C.checkedOn }).from(C).where(eq(C.code, code));
  return !!r?.on;
});
