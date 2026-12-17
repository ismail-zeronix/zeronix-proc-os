"use client";

import { Calculator, ChartColumn, CircleAlert, CircleCheck, ExternalLink, Info, ShieldCheck, TriangleAlert, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { amount } from "@/components/item-picker";
import { Input } from "@/components/ui/input";
import { longDay, round2 } from "@/lib/quotation";
import { MAX_ROUND_OFF } from "@/lib/purchases";
import { taxCodeLabel } from "@/lib/tax/doc-tax";
import { isPurchase, roundOffOf, type DocCheck } from "./state";
import type { Ed } from "./types";

const ICON = { ok: CircleCheck, stop: CircleAlert, warn: TriangleAlert, info: Info } as const;
const TONE = { ok: "text-emerald-600 dark:text-emerald-400", stop: "text-red-600 dark:text-red-400", warn: "text-amber-600 dark:text-amber-400", info: "text-muted-foreground" } as const;

function Card({ icon: Icon, title, aside, children }: { icon: LucideIcon; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid content-start gap-1 rounded-xl border bg-card p-3 text-sm" aria-label={title}>
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 text-muted-foreground" aria-hidden /> {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const Row = ({ label, children, className = "" }: { label: ReactNode; children: ReactNode; className?: string }) => (
  <div className={`flex items-center justify-between gap-2 ${className}`}>
    <span className="text-muted-foreground">{label}</span>
    <span className="tabular-nums">{children}</span>
  </div>
);

function Check({ c }: { c: DocCheck }) {
  const Icon = ICON[c.tone];
  return (
    <li className="flex items-start gap-2 text-xs">
      <Icon className={`mt-px size-3.5 shrink-0 ${TONE[c.tone]}`} aria-label={{ ok: "Done", stop: "Needed", warn: "Check", info: "Note" }[c.tone]} />
      <span className={c.tone === "stop" ? "font-medium" : c.tone === "info" ? "text-muted-foreground" : ""}>{c.text}</span>
    </li>
  );
}

/** What the customer owes, their limit and the room left, and their last invoice. Its place is kept before a customer is picked. */
function Balance({ ed }: { ed: Ed }) {
  const { info, s, p } = ed;
  const c = s.company ? info : null;
  const advance = c ? round2(c.advances.reduce((n, a) => n + a.left, 0)) : 0;
  const left = c?.creditLimit != null ? round2(c.creditLimit - c.owed) : null;
  return (
    <Card
      icon={Wallet}
      title="Customer balance"
      aside={
        s.company && (
          <Link href={`${p.base}/customers/${s.company.id}`} target="_blank" tabIndex={-1} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline">
            History <ExternalLink className="size-3" />
          </Link>
        )
      }
    >
      <Row label="Outstanding">
        <span className={c ? (c.overdue > 0 ? "font-medium text-amber-700 dark:text-amber-400" : "font-medium") : ""}>{c ? amount(c.owed) : "-"}</span>
      </Row>
      {c && c.overdue > 0 && (
        <Row label="Overdue">
          <span className="font-medium text-red-600 dark:text-red-400">{amount(c.overdue)}</span>
        </Row>
      )}
      <Row label="Credit limit">{c ? (c.creditLimit != null ? amount(c.creditLimit) : "Not set") : "-"}</Row>
      {left != null && (
        <Row label="Available credit">
          <span className={left < 0 ? "font-medium text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}>{amount(left)}</span>
        </Row>
      )}
      {advance > 0 && (
        <Row label="Advance held">
          <span className="text-emerald-700 dark:text-emerald-400">{amount(advance)}</span>
        </Row>
      )}
      <Row label={c?.last ? `Last invoice, ${longDay(c.last.date).replace(/ \d{4}$/, "")}` : "Last invoice"}>{c ? (c.last ? <span title={c.last.number}>{amount(c.last.total)}</span> : "None") : "-"}</Row>
    </Card>
  );
}

/** The right column: totals, the customer's balance, our profit and what still needs doing. Under the lines on a narrow screen. */
export function DocSide({ ed }: { ed: Ed }) {
  const { p, s, t, set, info } = ed;
  // a purchase order shows the totals and checks, like a bill; only a bill types the supplier's VAT and round-off
  const bill = isPurchase(s.type);
  const tax = t.tax;
  const held = s.type === "invoice" && !p.edit && info ? round2(info.advances.reduce((n, a) => n + a.left, 0)) : 0;
  const advance = s.useAdvance ? Math.min(held, tax.total) : 0;
  const view = ed.viewing ? p.view : null;
  const charged = s.type === "bill" && !view && !s.opening && tax.parts.some((x) => x.code === "SR");
  return (
    <div className="grid min-w-0 content-start gap-2 @min-[34rem]/side:grid-cols-2">
      <Card icon={Calculator} title="Summary" aside={<span className="text-xs text-muted-foreground">AED</span>}>
        <Row label="Subtotal">{amount(t.gross)}</Row>
        {t.discount > 0 && (
          <>
            <Row label="Discount">-{amount(t.discount)}</Row>
            <Row label="Taxable amount">{amount(tax.subtotal)}</Row>
          </>
        )}
        {charged ? (
          <Row label="VAT">
            <Input aria-label="VAT amount on their invoice" title="Type the VAT amount only when their invoice shows a different figure" inputMode="decimal" className="h-7 w-28 text-right" value={s.vatOverride} onChange={(e) => set({ vatOverride: e.target.value })} placeholder={String(tax.vat)} />
          </Row>
        ) : tax.parts.length > 1 ? (
          tax.parts.map((x) => (
            <Row key={x.code} label={`VAT ${taxCodeLabel(x.code)}`}>
              {amount(x.tax)}
            </Row>
          ))
        ) : (
          !s.opening && <Row label={`VAT${tax.parts[0] ? ` ${taxCodeLabel(tax.parts[0].code)}` : ""}`}>{amount(tax.vat)}</Row>
        )}
        {tax.selfAssessed > 0 && (
          <Row label="Reverse charge VAT, ours to report" className="text-xs">
            {amount(tax.selfAssessed)}
          </Row>
        )}
        {s.type === "bill" && !s.opening && (view ? roundOffOf(s) !== 0 : true) && (
          <Row label="Round-off">
            {view ? amount(roundOffOf(s)) : <Input aria-label="Round-off" title={`Only when their total is rounded, by AED ${MAX_ROUND_OFF} at most. Use a minus to round down.`} inputMode="text" className="h-7 w-28 text-right" value={s.roundOff} onChange={(e) => set({ roundOff: e.target.value })} placeholder="0" />}
          </Row>
        )}
        <div className="-mx-1 mt-1 flex items-baseline justify-between rounded-md bg-primary/10 px-2 py-1">
          <span className="font-semibold">Total</span>
          <span className="text-lg font-semibold tabular-nums">{amount(tax.total)}</span>
        </div>
        {view?.money.map(([label, value]) => (
          <Row key={label} label={label}>
            <span className="font-medium">{value}</span>
          </Row>
        ))}
        {held > 0 && (
          <>
            <label className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-muted-foreground">
                <input type="checkbox" checked={s.useAdvance} onChange={(e) => set({ useAdvance: e.target.checked })} /> Use advance ({amount(held)})
              </span>
              <span className="tabular-nums">{advance > 0 ? `-${amount(advance)}` : ""}</span>
            </label>
            {advance > 0 && (
              <div className="flex items-baseline justify-between font-semibold">
                <span>Balance due</span>
                <span className="tabular-nums">{amount(round2(tax.total - advance))}</span>
              </div>
            )}
          </>
        )}
      </Card>

      {!bill && p.settings.balance && <Balance ed={ed} />}

      {!bill && p.settings.profit && !view?.realProfit && (
        <Card icon={ChartColumn} title="Profit (internal)" aside={<span className="text-xs text-muted-foreground">{t.cost == null ? "" : "Estimated"}</span>}>
          {t.cost == null ? (
            <span className="text-xs text-muted-foreground">No cost known yet.</span>
          ) : (
            <>
              <Row label="Cost">{amount(t.cost)}</Row>
              <Row label="Profit">
                <span className={(t.profit ?? 0) < 0 ? "font-medium text-red-600 dark:text-red-400" : "font-medium"}>{amount(t.profit ?? 0)}</span>
              </Row>
              <Row label="Margin">
                <span className={t.marginPct != null && t.marginPct < p.settings.targetMargin ? "font-medium text-amber-700 dark:text-amber-400" : "font-medium"}>{t.marginPct != null ? `${t.marginPct}%` : "-"}</span>
              </Row>
              {t.uncosted > 0 && (
                <span className="text-xs text-muted-foreground">
                  {t.uncosted} line{t.uncosted === 1 ? " has" : "s have"} no cost and {t.uncosted === 1 ? "is" : "are"} not counted.
                </span>
              )}
            </>
          )}
        </Card>
      )}

      {view ? (
        view.more && <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-2 @min-[34rem]/side:col-span-2">{view.more}</div>
      ) : (
        <>
          {p.settings.checks && (
            <Card icon={ShieldCheck} title="Document checks">
              <ul className="grid gap-1">
                {ed.check.list.map((c) => (
                  <Check key={c.text} c={c} />
                ))}
              </ul>
            </Card>
          )}
          {p.scans}
        </>
      )}
    </div>
  );
}
