import { Banknote, ClipboardCheck, ClipboardPen, FileClock, PackageMinus, PhoneCall, ReceiptText, ScrollText, SquareCheckBig, Truck, PackageSearch } from "lucide-react";
import Link from "next/link";
import { Block } from "@/components/app/page";
import { TrendPanel } from "@/components/charts/trend-panel";
import { AmountList, NeedsList, type NeedLine } from "@/components/home/home-lists";
import { Skeleton } from "@/components/ui/skeleton";
import { can, type Access } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import type { CurrencyFormat } from "@/lib/currency";
import { homeNeeds, homeTrend, owesMost, type NeedKey } from "@/lib/home";
import { printersOf } from "@/lib/money";

export interface HomeProps {
  /** The person, as far as this home looks: on the owner's "Mine" view, limited to their own records. */
  access: Access;
  currency: CurrencyFormat;
}

/** A skeleton the same height as what it stands for, so nothing moves when it arrives. */
export const Wait = ({ h }: { h: string }) => <Skeleton className={`${h} w-full rounded-lg`} />;

const NEEDS: Record<NeedKey, Omit<NeedLine, "key" | "text" | "hint"> & { one: string; many: string }> = {
  late: { icon: ReceiptText, tone: "text-danger-fg", href: "/invoices?view=overdue", one: "1 invoice is late", many: "n invoices are late" },
  toBill: { icon: PackageSearch, tone: "text-warning-fg", href: "/sold-to-bill", one: "1 sold line has no supplier bill", many: "n sold lines have no supplier bill" },
  billsDue: { icon: Banknote, tone: "text-warning-fg", href: "/bills", one: "1 bill is due this week", many: "n bills are due this week" },
  poLate: { icon: ClipboardPen, tone: "text-warning-fg", href: "/purchase-orders?view=late", one: "1 purchase order is late", many: "n purchase orders are late" },
  cheques: { icon: ScrollText, tone: "text-warning-fg", href: "/cheques", one: "1 cheque is due at the bank", many: "n cheques are due at the bank" },
  vat: { icon: ClipboardCheck, tone: "text-warning-fg", href: "/vat", one: "A VAT return is waiting", many: "n VAT returns are waiting" },
  deliver: { icon: Truck, tone: "text-info-fg", href: "/orders", one: "1 order is ready to deliver", many: "n orders are ready to deliver" },
  toInvoice: { icon: ReceiptText, tone: "text-info-fg", href: "/orders?view=delivered", one: "1 delivered order has no invoice", many: "n delivered orders have no invoice" },
  quotes: { icon: FileClock, tone: "text-pending-fg", href: "/quotes?status=sent", one: "1 quote has no answer yet", many: "n quotes have no answer yet" },
  low: { icon: PackageMinus, tone: "text-warning-fg", href: "/stock?view=low", one: "1 item is running low", many: "n items are running low" },
  deals: { icon: PhoneCall, tone: "text-pending-fg", href: "/crm/deals", one: "1 deal waits for a follow-up", many: "n deals wait for a follow-up" },
  tasks: { icon: SquareCheckBig, tone: "text-info-fg", href: "/tasks", one: "1 task is due", many: "n tasks are due" },
};
/** The most pressing first. */
const ORDER = Object.keys(NEEDS) as NeedKey[];

/** "What needs you": the kinds of open work this person has, the most pressing first. `skip` leaves out what the home already lists. */
export async function NeedsBlock({ access, skip = [] }: { access: Access; skip?: NeedKey[] }) {
  const found = await homeNeeds(access);
  const list = ORDER.filter((k) => !skip.includes(k)).flatMap((k) => found.find((n) => n.key === k) ?? []);
  return (
    <Block title="What needs you" hint={list.length ? undefined : "nothing open"} flush={!!list.length}>
      {list.length ? (
        <NeedsList
          lines={list.map((n) => {
            const w = NEEDS[n.key];
            return { key: n.key, icon: w.icon, tone: w.tone, href: n.key === "deals" && access.seesAll ? "/crm/deals?who=all" : w.href, text: n.count === 1 ? w.one : w.many.replace("n ", `${n.count} `), hint: n.hint };
          })}
        />
      ) : (
        <p className="text-sm text-muted-foreground">You are up to date. Late invoices, bills to pay and other open work show here.</p>
      )}
    </Block>
  );
}

/** The customers who owe most, over the invoices this person may see. */
export async function OwesMostBlock({ access, currency }: HomeProps) {
  const rows = await owesMost(viewerOf(access));
  if (!rows.length) return null;
  const p = printersOf(currency);
  const open = can(access, "customers.see");
  return (
    <Block title={access.seesAll ? "Who owes most" : "Who owes you most"} hint={currency.code} flush>
      <AmountList lines={rows.map((r) => ({ id: r.id, name: r.name, amount: p.amount(r.owed), flag: r.late > 0 ? "late" : undefined, href: open ? `/customers/${r.id}` : undefined }))} />
    </Block>
  );
}

/** Sales by month (and all costs, for whoever may see them). */
export async function TrendBlock({ access, currency, title, months = 12 }: HomeProps & { title: string; months?: number }) {
  const t = await homeTrend(access);
  if (!t) return null;
  return (
    <TrendPanel
      title={title}
      hint={access.vat ? `${currency.code}, before VAT` : currency.code}
      format="aed"
      points={t.points.slice(-months)}
      series={[{ key: "sales", label: "Sales", color: "var(--series-1)" }, ...(t.costs ? [{ key: "costs", label: "All costs", color: "var(--series-2)" }] : [])]}
    />
  );
}

/** A small "All …" link for a block's heading. */
export const AllLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link href={href} className="text-xs font-medium text-primary hover:underline">
    {children}
  </Link>
);

