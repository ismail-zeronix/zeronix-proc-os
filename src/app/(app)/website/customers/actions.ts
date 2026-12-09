"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertApp } from "@/lib/auth/session";
import { attempt, type Result } from "@/lib/prospecting/result";
import { endSessions } from "@/lib/website/customer-sessions";

const id = z.number().int().positive();

/** Signs a shop customer out of one device, or of all (`sessionId` null). Their open pages reload within a minute. */
export async function endSessionsAction(customerId: number, sessionId: number | null): Promise<Result<number>> {
  return attempt(async () => {
    const me = await assertApp("website");
    const n = await endSessions(id.parse(customerId), id.nullable().parse(sessionId), me.id);
    revalidatePath("/website/customers");
    return n;
  });
}
