"use client";

import { useCallback, useTransition } from "react";
import { toast } from "sonner";
import type { Result } from "./actions";

/** Runs a console action: the button waits, a refusal is shown in the server's words, success in `ok`. */
export function useRun() {
  const [pending, start] = useTransition();
  const go = useCallback(
    <T extends object>(action: () => Promise<Result<T> | undefined>, ok?: string | ((r: T) => string), after?: (r: T) => void) =>
      start(async () => {
        const r = await action();
        if (!r) return;
        if (!r.ok) return void toast.error(r.error);
        if (ok) toast.success(typeof ok === "function" ? ok(r) : ok);
        after?.(r);
      }),
    [],
  );
  return [pending, go] as const;
}
