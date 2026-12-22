import { ExternalLink, FilePlus2, Mail, Phone } from "lucide-react";
import Link from "next/link";
import { ItemSheetPanel } from "@/components/items/item-sheet-panel";
import { InvoiceStateBadge } from "@/components/order-bits";
import { Button } from "@/components/ui/button";
import { can, type Access } from "@/lib/auth/session";
import { contactSheet, type SheetDoc } from "@/lib/contact-sheet";
import { companyMoney, companyWords } from "@/lib/org";
import { longDay } from "@/lib/quotation";

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-1">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Docs({ rows, href, money, end }: { rows: SheetDoc[]; href: (d: SheetDoc) => string; money: (n: number) => string; end?: (d: SheetDoc) => React.ReactNode }) {
  return (
    <ul className="divide-y rounded-lg border px-2.5">
      {rows.map((d) => (
        <li key={d.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
          <Link href={href(d)} className="min-w-0 truncate hover:underline">
            <span className="font-mono text-xs">{d.number}</span> <span className="text-xs text-muted-foreground">· {longDay(d.day)}</span>
          </Link>
          <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
            {end?.(d)}
            {money(d.total)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * A customer or supplier beside the Customers or Suppliers list (non-modal, `?contact=`): reach them, see what is owed,
 * their last papers, and start a new one, without leaving the list.
 */
export async function ContactSheetView({ access, contactId, side, closeHref }: { access: Access; contactId: number; side: "customer" | "supplier"; closeHref: string }) {
  const [s, { money }, words] = await Promise.all([contactSheet(access, contactId), companyMoney(), companyWords()]);
  if (!s) return null;
  const page = side === "supplier" ? `/suppliers/${s.id}` : `/customers/${s.id}`;
  const role = [s.customer ? "Customer" : null, s.supplier ? "Supplier" : null].filter(Boolean).join(" and ");
  return (
    <ItemSheetPanel
      closeHref={closeHref}
      title={<span className="truncate">{s.name}</span>}
      hint={[role, s.taxNumber ? `${words.taxId} ${s.taxNumber}` : "", s.region].filter(Boolean).join(" · ") || undefined}
      footer={
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href={page} />}>
            <ExternalLink /> Open
          </Button>
          {s.sales && can(access, "invoices.make") && (
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/invoices/new?company=${s.id}`} />}>
              <FilePlus2 /> Invoice
            </Button>
          )}
          {s.sales && can(access, "quotes.make") && (
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/quotes/new?company=${s.id}`} />}>
              <FilePlus2 /> Quote
            </Button>
          )}
          {s.purchases && can(access, "bills.make") && (
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/bills/new?supplier=${s.id}`} />}>
              <FilePlus2 /> Bill
            </Button>
          )}
        </div>
      }
    >
      <div className="grid gap-4">
        {(s.phone || s.email) && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {s.phone && (
              <a href={`tel:${s.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 text-link hover:underline">
                <Phone className="size-3.5" /> {s.phone}
              </a>
            )}
            {s.email && (
              <a href={`mailto:${s.email}`} className="inline-flex min-w-0 items-center gap-1.5 truncate text-link hover:underline">
                <Mail className="size-3.5" /> {s.email}
              </a>
            )}
          </div>
        )}

        {(s.seesOwed || s.seesOwing) && (
        <dl className="grid grid-cols-2 gap-2 rounded-lg border p-2.5 text-center">
          {s.seesOwed && (
            <div>
              <dt className="text-[11px] text-muted-foreground">Owes us</dt>
              <dd className={`text-sm font-semibold tabular-nums ${s.position.theyOweLate > 0 ? "text-danger-fg" : ""}`}>{money(s.position.theyOwe)}</dd>
              {s.position.theyOweLate > 0 && <dd className="text-[11px] text-danger-fg tabular-nums">{money(s.position.theyOweLate)} late</dd>}
            </div>
          )}
          {s.seesOwing && (
            <div>
              <dt className="text-[11px] text-muted-foreground">We owe them</dt>
              <dd className={`text-sm font-semibold tabular-nums ${s.position.weOweLate > 0 ? "text-warning-fg" : ""}`}>{money(s.position.weOwe)}</dd>
              {s.position.weOweLate > 0 && <dd className="text-[11px] text-warning-fg tabular-nums">{money(s.position.weOweLate)} past due</dd>}
            </div>
          )}
        </dl>
        )}

        {s.invoices.length > 0 && (
          <Part title="Last invoices">
            <Docs rows={s.invoices} href={(d) => `/invoices/${d.id}`} money={money} end={(d) => d.state && <InvoiceStateBadge state={d.state} />} />
          </Part>
        )}
        {s.quotes.length > 0 && (
          <Part title="Open quotes">
            <Docs rows={s.quotes} href={(d) => `/quotes/${d.id}`} money={money} />
          </Part>
        )}
        {s.bills.length > 0 && (
          <Part title="Last bills">
            <Docs rows={s.bills} href={(d) => `/bills/${d.id}`} money={money} />
          </Part>
        )}
        {!s.invoices.length && !s.quotes.length && !s.bills.length && <p className="text-sm text-muted-foreground">No papers yet.</p>}
      </div>
    </ItemSheetPanel>
  );
}
