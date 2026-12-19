"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import type { Result } from "@/lib/prospecting/result";
import type { JobPrice, PaidJob } from "@/lib/website/dfs-guard-core";
import { priceAction } from "../dataforseo-actions";
import { useSite } from "./use-site";

const usd = (v: number) => `$${v.toFixed(2)}`;

/**
 * A bulk DataForSEO button: gets the price first, and asks when it is not small change or was done lately. Render `dialog`
 * beside the button.
 */
export function usePaid(job: PaidJob, title: string) {
  const site = useSite();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [ask, setAsk] = useState<{ price: JobPrice; go: () => void } | null>(null);
  const run = <T,>(fn: () => Promise<Result<T>>, ok: (v: T) => string) => {
    const go = () =>
      start(async () => {
        const res = await fn();
        if (res.error !== undefined) return void toast.error(res.error);
        toast.success(ok(res.value));
        router.refresh();
      });
    start(async () => {
      const price = await priceAction(site, job);
      if (price.error !== undefined) return void toast.error(price.error);
      if (price.value.ask) setAsk({ price: price.value, go });
      else go();
    });
  };
  const p = ask?.price;
  const dialog = (
    <AlertDialog open={!!ask} onOpenChange={(o) => !o && setAsk(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}?</AlertDialogTitle>
          <AlertDialogDescription>
            {p && (
              <>
                This reads {p.detail}. It costs about <strong className="text-foreground">{usd(p.usd)}</strong>.
                {p.again && <span className="mt-2 block text-amber-700 dark:text-amber-400">It was done {p.again}. The answers will be nearly the same.</span>}
                <span className="mt-2 block">
                  Spent today {usd(p.todayUsd)} of {usd(p.dailyUsd)}, this month {usd(p.monthUsd)} of {usd(p.budgetUsd)}.
                </span>
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              ask?.go();
              setAsk(null);
            }}
          >
            Spend about {p ? usd(p.usd) : ""}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { pending, run, dialog };
}
