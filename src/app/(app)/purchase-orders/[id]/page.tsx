import { Pencil, Printer, Receipt } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { BackButton } from "@/components/back-button";
import { PhoneCards } from "@/components/phone-cards";
import { PoStateBadge } from "@/components/purchase-order-bits";
import { CancelPurchaseOrder, ClosePurchaseOrder, ReopenPurchaseOrder } from "@/components/purchase-order-ui";
import { SendPaper } from "@/components/send-paper";
import { StatStrip } from "@/components/stat-strip";
import { Button } from "@/components/ui/button";
import { requirePage } from "@/lib/access/guard";
import { can, seesCosts } from "@/lib/auth/session";
import { registeredOn } from "@/lib/book";
import { TZ } from "@/lib/dates";
import { termsLabel } from "@/lib/invoicing";
import { qtyText } from "@/lib/item-units";
import { exact, roundMoney } from "@/lib/money";
import { companyBook, companyMoney } from "@/lib/org";
import { lastSent, maySend } from "@/lib/paper-send";
import { getPurchaseOrder } from "@/lib/purchase-orders-data";
import { lineCost } from "@/lib/purchases";
import { longDay } from "@/lib/quotation";
import { taxCodeLabel } from "@/lib/tax/doc-tax";

export async function generateMetadata({ params }: PageProps<"/purchase-orders/[id]">) {
  await requirePage("purchaseOrders.see");
  const p = await getPurchaseOrder(Number((await params).id)).catch(() => null);
  return { title: p?.number ?? "Purchase order" };
}

/** One purchase order: what was ordered, what came on which bill and what is still to come. */
export default async function PurchaseOrderPage({ params }: PageProps<"/purchase-orders/[id]">) {
  const access = await requirePage("purchaseOrders.see");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const [p, { money }, book, sent] = await Promise.all([getPurchaseOrder(id), companyMoney(), companyBook(), lastSent("purchase_order", id)]);
  if (!p) notFound();
  const costs = seesCosts(access);
  const vat = registeredOn(book, p.orderDate);
  const open = p.status === "open";
  const live = p.bills.filter((b) => b.status !== "void");
  const coming = open ? roundMoney(p.lines.reduce((s, l) => s + l.left * l.unitCost, 0), book.decimals) : 0;
  const whole = p.lines.length;
  const done = p.lines.filter((l) => l.left <= 0).length;
  const edit = can(access, "purchaseOrders.edit");
  const numbers = costs ? 2 : 0;

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BackButton fallback="/purchase-orders" />
        <h1 className="font-mono text-lg font-semibold tracking-tight">{p.number}</h1>
        <PoStateBadge order={p} />
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          Purchase order ·{" "}
          <AppLink can={can(access, "suppliers.see")} href={`/suppliers/${p.supplierId}`} className="hover:text-foreground hover:underline">
            {p.supplier.name}
          </AppLink>
        </span>
        {open && edit && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/purchase-orders/${p.id}/edit`} />}>
            <Pencil /> Edit
          </Button>
        )}
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/print/purchase-order/${p.id}`} target="_blank" />}>
          <Printer /> Print / PDF
        </Button>
        {costs && maySend(access, "purchase-order") && p.status !== "cancelled" && <SendPaper paper={{ kind: "purchase-order", id: p.id }} />}
        {open && p.left > 0 && live.length > 0 && edit && <ClosePurchaseOrder id={p.id} number={p.number} />}
        {p.status === "closed" && p.left > 0 && edit && <ReopenPurchaseOrder id={p.id} number={p.number} />}
        {open && p.left > 0 && can(access, "bills.make") && (
          <Button size="sm" nativeButton={false} render={<Link href={`/bills/new?po=${p.id}`} />} title="The goods and the supplier's invoice are here: enter it with what came">
            <Receipt /> Make the bill
          </Button>
        )}
        {open && !live.length && can(access, "purchaseOrders.cancel") && <CancelPurchaseOrder id={p.id} number={p.number} />}
      </div>
      {!open && (
        <p className={`rounded-lg border px-3 py-2 text-sm ${p.status === "cancelled" ? "border-danger/30 bg-danger-subtle" : "bg-muted/40"}`}>
          {p.status === "cancelled" ? "Cancelled" : "Closed, nothing more is expected"}
          {p.endedAt ? ` on ${longDay(p.endedAt.toISOString().slice(0, 10))}` : ""}: {p.endReason}
        </p>
      )}

      <StatStrip
        items={[
          ...(costs ? [{ label: vat ? "Total with VAT" : "Total", value: money(p.total), hint: vat ? `${money(p.subtotal)} + VAT ${money(p.vatAmount)}` : undefined }] : []),
          { label: "Received in full", value: `${done} of ${whole} line${whole === 1 ? "" : "s"}`, hint: live.length ? `on ${live.length} bill${live.length === 1 ? "" : "s"}` : "no bill yet" },
          ...(costs ? [{ label: "Still to come", value: money(coming), hint: vat ? "before VAT" : undefined }] : []),
          { label: "Expected on", value: p.expectedOn ? longDay(p.expectedOn) : "Not agreed", hint: `ordered on ${longDay(p.orderDate)}` },
        ]}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="overflow-x-auto rounded-xl border bg-card">
          <PhoneCards>
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-3 py-2 text-left font-medium">Item</th>
                  {costs && vat && <th className="px-3 py-2 text-left font-medium">VAT</th>}
                  <th className="px-3 py-2 text-right font-medium">Ordered</th>
                  <th className="px-3 py-2 text-right font-medium">Received</th>
                  <th className="px-3 py-2 text-right font-medium">Still to come</th>
                  {costs && <th className="px-3 py-2 text-right font-medium">Unit price</th>}
                  {costs && <th className="px-3 py-2 text-right font-medium">Amount</th>}
                </tr>
              </thead>
              <tbody>
                {p.lines.map((l) => (
                  <tr key={l.id} className="border-b last:border-0">
                    <td className="px-3 py-1.5">{l.description}</td>
                    {costs && vat && <td className="px-3 py-1.5 text-xs whitespace-nowrap text-muted-foreground">{taxCodeLabel(l.taxCode, book)}</td>}
                    <td className="px-3 py-1.5 text-right whitespace-nowrap tabular-nums">{qtyText(l)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{l.billed ? qtyText({ ...l, qty: l.billed }) : "-"}</td>
                    <td className={`px-3 py-1.5 text-right tabular-nums ${open && l.left > 0 ? "font-medium" : "text-muted-foreground"}`}>{open && l.left > 0 ? qtyText({ ...l, qty: l.left }) : "-"}</td>
                    {costs && <td className="px-3 py-1.5 text-right whitespace-nowrap tabular-nums">{money(l.unitCost)}</td>}
                    {costs && <td className="px-3 py-1.5 text-right whitespace-nowrap tabular-nums">{money(lineCost(l, book.decimals))}</td>}
                  </tr>
                ))}
              </tbody>
              {costs && (
                <tfoot className="text-xs">
                  {vat &&
                    [
                      ["Subtotal", p.subtotal],
                      ["VAT", p.vatAmount],
                    ].map(([label, n], i) => (
                      <tr key={label} className={i ? "" : "border-t"}>
                        <td colSpan={4 + numbers} className="px-3 py-1 text-right text-muted-foreground">
                          {label}
                        </td>
                        <td className="px-3 py-1 text-right tabular-nums">{money(Number(n))}</td>
                      </tr>
                    ))}
                  <tr className={vat ? "" : "border-t"}>
                    <td colSpan={(vat ? 4 : 3) + numbers} className="px-3 py-1 text-right font-medium">
                      Total
                    </td>
                    <td className="px-3 py-1 text-right font-semibold tabular-nums">{money(exact(p.total))}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </PhoneCards>
        </section>

        <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
          <section className="rounded-xl border bg-card">
            <h2 className="border-b px-3 py-2 text-sm font-medium">Bills from it</h2>
            <ul className="divide-y">
              {p.bills.map((b) => (
                <li key={b.id} className={`flex items-center gap-2 px-3 py-2 text-sm ${b.status === "void" ? "opacity-60" : ""}`}>
                  <div className="min-w-0 flex-1">
                    <AppLink can={can(access, "bills.see")} href={`/bills/${b.id}`} className={`font-mono text-xs font-medium hover:underline ${b.status === "void" ? "line-through" : ""}`}>
                      {b.number}
                    </AppLink>
                    <div className="truncate text-xs text-muted-foreground">
                      {longDay(b.billDate)}
                      {b.supplierRef ? ` · their no. ${b.supplierRef}` : ""}
                      {b.status === "void" ? " · void" : ""}
                    </div>
                  </div>
                  {costs && <span className="tabular-nums">{money(b.total)}</span>}
                </li>
              ))}
              {!p.bills.length && <li className="px-3 py-4 text-center text-xs text-muted-foreground">{open ? "None yet. Make the bill when the supplier's invoice arrives." : "None."}</li>}
            </ul>
          </section>
          <section className="grid gap-1.5 rounded-xl border bg-card p-3 text-xs">
            {(
              [
                ["Pay within", termsLabel(p.termsDays)],
                ["Their quotation", p.supplierRef],
                ["Made by", p.author],
                ["Last emailed", sent ? `${sent.to}, ${new Date(sent.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: TZ })}` : ""],
              ] as const
            )
              .filter(([, x]) => x)
              .map(([k, x]) => (
                <div key={k} className="flex justify-between gap-2">
                  <span className="text-muted-foreground">{k}</span>
                  <span className="min-w-0 truncate" title={x}>
                    {x}
                  </span>
                </div>
              ))}
            {p.order && (
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">For order</span>
                <AppLink can={can(access, "orders.see")} href={`/orders/${p.order.id}`} className="truncate font-mono hover:underline">
                  {p.order.number} · {p.order.companyName}
                </AppLink>
              </div>
            )}
            {p.deliverTo && (
              <div className="grid gap-0.5 border-t pt-1.5">
                <span className="text-muted-foreground">Deliver to</span>
                <span className="whitespace-pre-line">{p.deliverTo}</span>
              </div>
            )}
            {p.notes && <p className="border-t pt-1.5 whitespace-pre-line">{p.notes}</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
