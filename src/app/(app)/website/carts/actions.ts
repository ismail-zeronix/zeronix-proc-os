"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertApp } from "@/lib/auth/session";
import { attempt, Problem, type Result } from "@/lib/prospecting/result";
import { UserError } from "@/lib/user-error";
import { dismissCart, sendCartReminder } from "@/lib/website/carts";
import { CART_OFFERS } from "@/lib/website/carts-core";

const id = z.number().int().positive();

/** Sends the reminder email now, with the offer picked (its link brings the cart back with the offer applied). */
export async function sendCartReminderAction(cartId: number, offer: string, subject: string, message: string): Promise<Result<null>> {
  return attempt(async () => {
    const user = await assertApp("website");
    try {
      await sendCartReminder(id.parse(cartId), z.enum(CART_OFFERS).parse(offer), z.string().max(200).parse(subject), z.string().max(4000).parse(message), user.id);
    } catch (e) {
      if (e instanceof UserError) throw new Problem(e.message);
      throw e;
    }
    revalidatePath("/website", "layout");
    return null;
  });
}

/** Hides a cart from the lists (spam, a test, a customer who ordered by phone); undo brings it back. */
export async function dismissCartAction(cartId: number, dismissed: boolean): Promise<Result<null>> {
  return attempt(async () => {
    await assertApp("website");
    await dismissCart(id.parse(cartId), z.boolean().parse(dismissed));
    revalidatePath("/website", "layout");
    return null;
  });
}
