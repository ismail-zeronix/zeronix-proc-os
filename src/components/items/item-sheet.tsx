import { ExternalLink, FilePlus2 } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { can, type Access } from "@/lib/auth/session";
import { moveKindLabel, type MoveKind } from "@/lib/inventory/costing";
import { itemSheet } from "@/lib/item-sheet";
import { roundQty } from "@/lib/money";
import { companyMoney } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import { ItemSheetPanel } from "./item-sheet-panel";


/** A part of the sheet with its title and what it holds. */
function Part({ title, hint, children }: { title: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="grid gap-1">
      <h3 className="flex items-baseline justify-between gap-2 text-xs font-medium text-muted-foreground">
        <span>{title}</span>
        {hint && <span className="font-normal">{hint}</span>}
      </h3>
      {children}
    </section>
  );
}

/** One line of a list on the sheet: what, then the numbers at the end. */
function Row({ href, children, end }: { href?: string; children: React.ReactNode; end: React.ReactNode }) {
  const body = <span className="min-w-0 truncate">{children}</span>;
  return (
    <li className="flex items-baseline justify-between gap-3 py-1 text-sm">
      {href ? (
        <Link href={href} className="min-w-0 truncate hover:underline">
          {children}
        </Link>
      ) : (
        body
      )}
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{end}</span>
    </li>
  );
}

/**
 * One item beside the Items or Stock list (non-modal): what is on hand and what it is worth, what was sold of it and
 * still waits for a supplier bill, the invoices it was sold on, the bills it came on, and the last stock moves.
 */
export async function ItemSheetView({ access, itemId, closeHref }: { access: Access; itemId: number; closeHref: string }) {
  const [s, { money }] = await Promise.all([itemSheet(access, itemId), companyMoney()]);
  if (!s) return null;
  const q = (n: number) => `${roundQty(n)} ${s.unit}`;
  const waitingQty = s.waiting.reduce((t, w) => t + w.qty, 0);
  return (
    <ItemSheetPanel
      closeHref={closeHref}
      title={
        <>
          <span className="truncate">{s.name}</span>
          <span className="font-mono text-xs font-normal text-muted-foreground">{s.sku}</span>
        </>
      }
      hint={[s.partNumber, s.aliases.length ? `also written ${s.aliases.slice(0, 2).join(", ")}${s.aliases.length > 2 ? "…" : ""}` : ""].filter(Boolean).join(" · ") || undefined}
      footer={
        <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/items/${s.id}`} />}>
          <ExternalLink /> Open item
        </Button>
      }
    >
      <div className="grid gap-4">
        <dl className="grid grid-cols-3 gap-2 rounded-lg border p-2.5 text-center">
          <div>
            <dt className="text-[11px] text-muted-foreground">On hand</dt>
            <dd className={`text-sm font-semibold tabular-nums ${s.onHand < 0 ? "text-danger-fg" : ""}`}>{s.trackStock ? q(s.onHand) : "not kept"}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted-foreground">Worth</dt>
            <dd className="text-sm font-semibold tabular-nums">{s.trackStock && s.stockValue != null ? money(s.stockValue) : "-"}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted-foreground">Average cost</dt>
            <dd className="text-sm font-semibold tabular-nums">{s.trackStock && s.avgCost != null ? money(s.avgCost) : "-"}</dd>
          </div>
        </dl>

        {s.waiting.length > 0 && (
          <Part title="Sold, no supplier bill yet" hint={<span className="text-warning-fg">{q(waitingQty)}</span>}>
            <ul className="divide-y rounded-lg border border-warning-subtle px-2.5">
              {s.waiting.map((w) => (
                <Row key={`${w.kind}-${w.invoiceItemId}`} href={`/invoices/${w.invoiceId}`} end={q(w.qty)}>
                  {w.invoiceNumber} · {w.customer}{" "}
                  <Badge variant={w.kind === "buy" ? "info" : "warning"} className="ms-1 h-4 px-1 text-[10px] font-normal">
                    {w.kind === "buy" ? "bought for it" : "sold short"}
                  </Badge>
                </Row>
              ))}
            </ul>
            {can(access, "bills.make") && (
              <Button size="xs" variant="outline" className="justify-self-start" nativeButton={false} render={<Link href={`/bills/new?invoice=${s.waiting[0].invoiceId}`} />}>
                <FilePlus2 /> Add the bill
              </Button>
            )}
          </Part>
        )}

        <Part title={`Sold on ${s.sold.count} invoice${s.sold.count === 1 ? "" : "s"}`} hint={s.sold.count ? q(s.sold.qty) : undefined}>
          {s.sold.last.length ? (
            <ul className="divide-y rounded-lg border px-2.5">
              {s.sold.last.map((i) => (
                <Row key={i.id} href={`/invoices/${i.id}`} end={`${q(i.qty)} · ${longDay(i.date)}`}>
                  {i.number} · {i.customer}
                </Row>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">Not sold yet.</p>
          )}
        </Part>

        {s.bought && (
          <Part title="Came on bills">
            {s.bought.length ? (
              <ul className="divide-y rounded-lg border px-2.5">
                {s.bought.map((b) => (
                  <Row key={b.id} href={`/bills/${b.id}`} end={`${q(b.qty)}${b.unitCost != null ? ` at ${money(b.unitCost)}` : ""} · ${longDay(b.date)}`}>
                    {b.number} · {b.supplier}
                  </Row>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">No bill for it yet.</p>
            )}
          </Part>
        )}

        {s.moves && (
          <Part title="Last stock moves">
            {s.moves.length ? (
              <ul className="divide-y rounded-lg border px-2.5">
                {s.moves.map((m) => (
                  <Row key={m.id} href={m.href} end={`${m.qty > 0 ? "+" : ""}${roundQty(m.qty)} → ${roundQty(m.after)}`}>
                    {moveKindLabel[m.kind as MoveKind] ?? m.kind} · {m.source} · {longDay(m.date)}
                  </Row>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">No stock moves yet.</p>
            )}
          </Part>
        )}
      </div>
    </ItemSheetPanel>
  );
}
