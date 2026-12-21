import { PeekLink } from "@/components/peek-link";
import { InvoiceStateBadge } from "@/components/order-bits";
import { Empty } from "@/components/stat-tile";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UserAvatar } from "@/components/user-avatar";
import type { InvoiceRow } from "@/lib/accounts-data";
import { longDay } from "@/lib/quotation";
import { companyMoney } from "@/lib/org";

/** Invoices with what is still owed and how late, as on a customer's page. */
export async function InvoiceTable({ rows, empty, showCustomer = true }: { rows: InvoiceRow[]; empty: string; showCustomer?: boolean }) {
  const { money } = await companyMoney();
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <Table cards>
        <TableHeader>
          <TableRow className="text-xs">
            <TableHead>Invoice</TableHead>
            {showCustomer && <TableHead>Customer</TableHead>}
            <TableHead className="hidden md:table-cell">Due</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="text-right">Owed</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="hidden lg:table-cell">Owner</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((i) => (
            <TableRow key={i.id} className={i.state.key === "cancelled" ? "opacity-60" : ""}>
              <TableCell className="py-1.5">
                <PeekLink kind="invoice" id={i.id} href={`/invoices/${i.id}`} className="font-mono text-sm font-medium hover:underline">
                  {i.number}
                </PeekLink>
                <div className="text-xs text-muted-foreground">{longDay(i.issueDate)}</div>
              </TableCell>
              {showCustomer && (
                <TableCell className="max-w-64 py-1.5">
                  <PeekLink kind="contact" id={i.companyId} href={`/customers/${i.companyId}`} className="block truncate font-medium hover:underline">
                    {i.customerName}
                  </PeekLink>
                </TableCell>
              )}
              <TableCell className="hidden py-1.5 text-xs whitespace-nowrap md:table-cell">{longDay(i.dueDate)}</TableCell>
              <TableCell className="py-1.5 text-right tabular-nums">{money(i.total)}</TableCell>
              <TableCell className="py-1.5 text-right font-medium tabular-nums">{i.state.balance > 0 ? money(i.state.balance) : "-"}</TableCell>
              <TableCell className="py-1.5">
                <InvoiceStateBadge state={i.state} />
              </TableCell>
              <TableCell className="hidden py-1.5 lg:table-cell">{i.ownerName ? <UserAvatar name={i.ownerName} size={24} /> : "-"}</TableCell>
            </TableRow>
          ))}
          {!rows.length && (
            <TableRow>
              <TableCell colSpan={showCustomer ? 7 : 6}>
                <Empty>{empty}</Empty>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
