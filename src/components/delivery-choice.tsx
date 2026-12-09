import Link from "next/link";
import { Button } from "@/components/ui/button";

/** With header (our details, quantities) or without (nothing of ours: customer, items, prices and totals) on a delivery note's print page. */
export function DeliveryChoice({ base, plain }: { base: string; plain: boolean }) {
  return (
    <div className="flex items-center rounded-md border bg-background p-0.5" role="group" aria-label="Delivery note format">
      <Button size="sm" variant={plain ? "ghost" : "secondary"} nativeButton={false} render={<Link href={base} replace />} title="Our logo and details, the items and quantities">
        With header
      </Button>
      <Button size="sm" variant={plain ? "secondary" : "ghost"} nativeButton={false} render={<Link href={`${base}&plain=1`} replace />} title="Nothing of ours: the customer, the items, prices and totals">
        Without header
      </Button>
    </div>
  );
}
