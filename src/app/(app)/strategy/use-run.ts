"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { errorText } from "@/lib/user-error";

/** Runs a server action with a pending flag and a toast; returns true when it worked. */
export function useRun() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<unknown>, ok?: string, after?: () => void) =>
    start(async () => {
      try {
        await fn();
        if (ok) toast.success(ok);
        after?.();
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return { pending, run };
}

/** "" for an empty input, a number otherwise. */
export const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s));
