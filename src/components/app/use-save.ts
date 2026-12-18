"use client";

import { useCallback, useTransition } from "react";
import { toast } from "sonner";
import { errorText } from "@/lib/user-error";

/**
 * Runs a server action from a button or a form: the button waits, the answer is said once, and a refusal is shown in the
 * server's own words. The action itself refreshes the page (revalidatePath).
 *
 * `undo`: what brings the old state back; the message then carries an Undo button.
 */
export function useSave() {
  const [pending, start] = useTransition();
  const save = useCallback(
    <T>(action: () => Promise<T>, said?: string | ((r: T) => string | undefined), more: { after?: (r: T) => void; undo?: (r: T) => Promise<unknown>; hint?: string } = {}) =>
      start(async () => {
        try {
          const r = await action();
          const text = typeof said === "function" ? said(r) : said;
          const { undo } = more;
          if (text)
            toast.success(text, {
              description: more.hint,
              action: undo && {
                label: "Undo",
                onClick: () =>
                  void undo(r).then(
                    () => toast.success("Put back"),
                    (e) => toast.error(errorText(e)),
                  ),
              },
            });
          more.after?.(r);
        } catch (e) {
          toast.error(errorText(e));
        }
      }),
    [],
  );
  return [pending, save] as const;
}
