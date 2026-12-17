"use client";

import { Ban, CircleCheck, Clock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { cancelPurchaseOrder } from "@/app/(app)/accounts/po-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { WhyDialog } from "@/components/why-dialog";
import { errorText } from "@/lib/user-error";

const STATUS = {
  open: { icon: Clock, label: "Open", cls: "bg-blue-500/15 text-blue-700 dark:text-blue-400" },
  received: { icon: CircleCheck, label: "Received", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  cancelled: { icon: Ban, label: "Cancelled", cls: "bg-slate-500/15 text-slate-600 dark:text-slate-300" },
} as const;

/** Open, Received (its bill is saved) or Cancelled. */
export function PoStatusBadge({ status }: { status: string }) {
  const s = STATUS[status as keyof typeof STATUS] ?? STATUS.open;
  return (
    <Badge variant="secondary" className={s.cls}>
      <s.icon /> {s.label}
    </Badge>
  );
}

/** Cancels an open purchase order, with the reason. */
export function CancelPoButton({ poId, number }: { poId: number; number: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="ghost" size="icon-sm" aria-label={`Cancel purchase order ${number}`} title="Cancel the purchase order" onClick={() => setOpen(true)}>
        <Ban />
      </Button>
      <WhyDialog
        open={open}
        onOpenChange={setOpen}
        title={`Cancel ${number}?`}
        text="It stays in the list as cancelled, with the reason. Nothing was posted, so nothing else changes."
        first=""
        quick={["Supplier cannot deliver", "Bought elsewhere", "Customer cancelled", "Made by mistake"]}
        pending={pending}
        onSave={(why) =>
          start(async () => {
            try {
              await cancelPurchaseOrder(poId, why);
              toast.success(`${number} cancelled`);
              setOpen(false);
              router.refresh();
            } catch (e) {
              toast.error(errorText(e));
            }
          })
        }
      />
    </>
  );
}
