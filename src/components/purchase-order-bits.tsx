import { AlertTriangle, Ban, CheckCircle2, CircleDashed, Clock, PackageX } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { dubaiToday } from "@/lib/dates";
import { companyMoney } from "@/lib/org";
import { poState, type PoStateKey } from "@/lib/purchase-orders";
import type { PurchaseOrderRow } from "@/lib/purchase-orders-data";
import { longDay } from "@/lib/quotation";

const LOOK: Record<PoStateKey, { icon: typeof Clock; cls: string }> = {
  waiting: { icon: Clock, cls: "bg-info-subtle text-info-fg" },
  part: { icon: CircleDashed, cls: "bg-warning-subtle text-warning-fg" },
  late: { icon: AlertTriangle, cls: "bg-danger-subtle text-danger-fg" },
  billed: { icon: CheckCircle2, cls: "bg-success-subtle text-success-fg" },
  closed: { icon: PackageX, cls: "bg-neutral-subtle text-neutral-fg" },
  cancelled: { icon: Ban, cls: "bg-neutral-subtle text-neutral-fg" },
};

/** Waiting / Part received / Late / Received / Closed / Cancelled, always an icon and a word. */
export function PoStateBadge({ order }: { order: Parameters<typeof poState>[0] }) {
  const state = poState(order, dubaiToday());
  const { icon: Icon, cls } = LOOK[state.key];
  return (
    <Badge variant="secondary" className={cls}>
      <Icon /> {state.label}
    </Badge>
  );
}

/** The purchase orders of a supplier or of a customer order, one line each. `costs` off: without amounts. */
export async function PurchaseOrderLines({ rows, costs, supplier }: { rows: PurchaseOrderRow[]; costs: boolean; /** Name the supplier (where it is not the page's own). */ supplier?: boolean }) {
  const { money } = await companyMoney();
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {rows.map((p) => (
        <li key={p.id} className={p.status === "cancelled" ? "opacity-60" : ""}>
          <Link href={`/purchase-orders/${p.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-sm hover:bg-muted">
            <span className="font-mono font-medium">{p.number}</span>
            <PoStateBadge order={p} />
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
              {supplier ? `${p.supplierName} · ` : ""}
              {longDay(p.orderDate)}
              {p.expectedOn ? ` · expected ${longDay(p.expectedOn)}` : ""}
              {!supplier && p.orderNumber ? ` · for ${p.orderNumber}` : ""}
            </span>
            {costs && <span className="tabular-nums">{money(p.total)}</span>}
          </Link>
        </li>
      ))}
      {!rows.length && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No purchase orders yet.</li>}
    </ul>
  );
}
