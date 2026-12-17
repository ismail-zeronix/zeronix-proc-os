"use server";

import { z } from "zod";
import { assertFinance } from "@/lib/auth/session";
import { findTwin } from "@/lib/doc-twins";
import { dayString, toFils } from "@/lib/validation";
import { parseInput } from "@/lib/user-error";

const twinSchema = z.object({
  kind: z.enum(["invoice", "receipt"]),
  companyId: z.number().int().positive(),
  amount: z.number().positive().max(1e10).transform(toFils),
  date: dayString("Pick a valid date"),
});

/** Asked by the form just before it saves a new invoice or receipt: does this one look entered already? Null: no. */
export async function twinOf(input: z.input<typeof twinSchema>): Promise<string | null> {
  await assertFinance();
  return findTwin(parseInput(twinSchema, input));
}
