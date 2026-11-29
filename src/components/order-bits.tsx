import { AlertTriangle, Ban, CheckCircle2, CircleDashed, Clock, PackageCheck, Receipt, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { InvoiceStateKey } from "@/lib/invoicing";
import { orderStatusLabel } from "@/lib/invoicing";

const ORDER: Record<string, { icon: typeof Truck; cls: string }> = {
  open: { icon: Clock, cls: "bg-info-subtle text-info-fg" },
  delivered: { icon: Truck, cls: "bg-ai-subtle text-ai-fg" },
  invoiced: { icon: PackageCheck, cls: "bg-success-subtle text-success-fg" },
  cancelled: { icon: Ban, cls: "bg-neutral-subtle text-neutral-fg" },
};

/** Confirmed / Delivered / Invoiced / Cancelled, always an icon and a word. */
export function OrderStatusBadge({ status }: { status: string }) {
  const { icon: Icon, cls } = ORDER[status] ?? ORDER.open;
  return (
    <Badge variant="secondary" className={cls}>
      <Icon /> {orderStatusLabel(status)}
    </Badge>
  );
}

const INV: Record<InvoiceStateKey, { icon: typeof Truck; cls: string }> = {
  unpaid: { icon: Receipt, cls: "bg-info-subtle text-info-fg" },
  part: { icon: CircleDashed, cls: "bg-warning-subtle text-warning-fg" },
  overdue: { icon: AlertTriangle, cls: "bg-danger-subtle text-danger-fg" },
  paid: { icon: CheckCircle2, cls: "bg-success-subtle text-success-fg" },
  cancelled: { icon: Ban, cls: "bg-neutral-subtle text-neutral-fg" },
};

/** Due in 5 days / Part paid / Overdue 12 days / Paid / Cancelled. */
export function InvoiceStateBadge({ state }: { state: { key: InvoiceStateKey; label: string } }) {
  const { icon: Icon, cls } = INV[state.key];
  return (
    <Badge variant="secondary" className={cls}>
      <Icon /> {state.label}
    </Badge>
  );
}
