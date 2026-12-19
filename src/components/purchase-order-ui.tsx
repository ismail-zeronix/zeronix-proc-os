"use client";

import { Ban, PackageX, RotateCcw } from "lucide-react";
import { cancelPurchaseOrder, closePurchaseOrder, reopenPurchaseOrder } from "@/app/(app)/purchase-orders/actions";
import { useSave } from "@/components/app/use-save";
import { Button } from "@/components/ui/button";

/** An order nothing came of. */
export function CancelPurchaseOrder({ id, number }: { id: number; number: string }) {
  const [pending, save] = useSave();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Cancel ${number}`}
      title="Cancel this purchase order"
      pending={pending}
      onClick={() => {
        const why = prompt(`Cancel ${number}? Tell the supplier too. Why is it cancelled?`);
        if (why) save(() => cancelPurchaseOrder(id, why), `${number} cancelled`);
      }}
    >
      <Ban />
    </Button>
  );
}

/** A part came and the rest will not. */
export function ClosePurchaseOrder({ id, number }: { id: number; number: string }) {
  const [pending, save] = useSave();
  return (
    <Button
      variant="outline"
      size="sm"
      title="The rest is not coming any more: stop waiting for it"
      pending={pending}
      onClick={() => {
        const why = prompt(`Close ${number}? What came stays as it was billed, and the rest is no longer expected. Why?`);
        if (why) save(() => closePurchaseOrder(id, why), `${number} closed`);
      }}
    >
      <PackageX /> Close
    </Button>
  );
}

export function ReopenPurchaseOrder({ id, number }: { id: number; number: string }) {
  const [pending, save] = useSave();
  return (
    <Button variant="outline" size="sm" title="The rest is coming after all" pending={pending} onClick={() => save(() => reopenPurchaseOrder(id), `${number} is open again`)}>
      <RotateCcw /> Open again
    </Button>
  );
}
