"use client";

import { Trash2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { salesBaseOf } from "@/lib/sales-base";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { QUOTE_STATUSES } from "@/lib/quotation";
import { deleteQuote, setQuoteStatus } from "../../quote-actions";
import { errorText } from "@/lib/user-error";

function useRun() {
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
  return [pending, run] as const;
}

/** Where the quote is in its life. Choosing Sent or Accepted also moves the deal (the page says so before it happens). */
export function StatusSelect({ quoteId, status, dealStage, locked }: { quoteId: number; status: string; dealStage: string; /** Accepted: only an admin takes that back. */ locked: boolean }) {
  const [pending, run] = useRun();
  const choose = (to: string) => {
    if (to === "accepted" && dealStage !== "won" && !confirm("The customer accepted this quote. This marks the deal as Won at the quoted amount. Continue?")) return;
    run(async () => {
      const r = await setQuoteStatus(quoteId, to);
      if (r.stage === "won") toast.success("Deal marked as won");
      else if (r.stage === "quoted") toast.success("Deal moved to Quote sent");
      else toast.success("Status updated");
    });
  };
  return (
    <NativeSelect size="sm" aria-label="Quote status" value={status === "expired" ? "sent" : status} disabled={pending || locked} title={locked ? "Accepted: only an admin can take that back" : undefined} onChange={(e) => choose(e.target.value)}>
      {QUOTE_STATUSES.filter((s) => s.key !== "expired").map((s) => (
        <NativeSelectOption key={s.key} value={s.key}>
          {s.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

export function DeleteQuote({ quoteId, number }: { quoteId: number; number: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [pending, run] = useRun();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="text-muted-foreground hover:text-destructive"
      aria-label="Delete this quote"
      title="Delete this quote"
      pending={pending}
      onClick={() => confirm(`Delete quote ${number}? This cannot be undone.`) && run(() => deleteQuote(quoteId), "Quote deleted", () => router.replace(`${salesBaseOf(pathname)}/quotes`))}
    >
      <Trash2 />
    </Button>
  );
}
