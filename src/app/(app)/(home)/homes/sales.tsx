import { Plus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Figure, Figures } from "@/components/app/figures";
import { MoneyWhole } from "@/components/app/money";
import { Block } from "@/components/app/page";
import type { Tone } from "@/components/app/status-pill";
import { HomeColumns } from "@/components/home/home-lists";
import { TargetFigure } from "@/components/home/target-ring";
import { TodoList, type TodoRow } from "@/components/home/todo-list";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { homeFigures } from "@/lib/home";
import { myMonth, openDeals, quotesWaiting, todoFor, type Todo } from "@/lib/home-data";
import { printersOf, type Printers } from "@/lib/money";
import { STAGES } from "@/lib/sales";
import { createsFor } from "@/modules/menu";
import { finishTask } from "../actions";
import { Change, Pipeline } from "./company";
import { TrendBlock, Wait, type HomeProps } from "./shared";

/**
 * A salesperson's day, and the owner's "Mine": what to do now first, then the month against the target. `access`
 * is already limited to their own records.
 */
export function SalesHome({ access, currency }: HomeProps) {
  const makes = createsFor({ rights: access.rights, features: access.features }).filter((c) => ["lead", "quote", "invoice", "receipt"].includes(c.key));
  return (
    <>
      <Suspense fallback={<Wait h="h-[4.625rem]" />}>
        <SalesFigures access={access} currency={currency} />
      </Suspense>
      <HomeColumns
        main={
          <Suspense fallback={<Wait h="h-80" />}>
            <Todo access={access} currency={currency} />
          </Suspense>
        }
        side={
          <>
            {!!makes.length && (
              <Block title="Quick make">
                <div className="grid grid-cols-2 gap-2">
                  {makes.map((c) => (
                    <Button key={c.key} variant="outline" size="sm" className="justify-start" nativeButton={false} render={<Link href={c.href} />}>
                      <Plus /> {c.label}
                    </Button>
                  ))}
                </div>
              </Block>
            )}
            {can(access, "leads.see") && (
              <Suspense fallback={<Wait h="h-36" />}>
                <Pipeline access={access} currency={currency} mine />
              </Suspense>
            )}
            <Suspense fallback={<Wait h="h-72" />}>
              <TrendBlock access={access} currency={currency} title="My sales by month" months={6} />
            </Suspense>
          </>
        }
      />
    </>
  );
}

async function SalesFigures({ access, currency }: HomeProps) {
  const v = viewerOf(access);
  const money = can(access, "invoices.see") && can(access, "prices.see");
  const [month, quotes, deals, f] = await Promise.all([
    money ? myMonth(access.user.id) : null,
    can(access, "quotes.see") ? quotesWaiting(v) : null,
    can(access, "leads.see") ? openDeals(v) : null,
    money ? homeFigures(access) : null,
  ]);
  const p = printersOf(currency);
  // with the ring on a whole row of a two-column strip, the last of four takes a whole row too, so none is left alone
  const lastWide = !!month?.target && !!quotes && !!deals && !!f?.owed ? "@max-3xl:col-span-2" : "";
  const list: React.ReactNode[] = [];
  if (month?.target)
    list.push(
      <TargetFigure key="target" pct={(month.sold / month.target) * 100} sold={p.whole(month.sold)} target={p.whole(month.target)} left={month.sold < month.target ? p.whole(month.target - month.sold) : null} daysLeft={month.daysLeft} />,
    );
  else if (month)
    list.push(
      <Figure key="sold" label="You sold this month" hint={<Change now={month.sold} before={month.before} />} href="/invoices?view=all">
        <MoneyWhole value={month.sold} currency={currency} />
      </Figure>,
    );
  if (quotes)
    list.push(
      <Figure key="quotes" label="Quotes waiting" hint={quotes.soon ? <span className="text-warning-fg">{quotes.soon} run out within 3 days</span> : quotes.count ? "none runs out this week" : "no quote waiting"} href="/quotes?status=sent">
        {quotes.count} {money && <span className="text-sm font-normal text-muted-foreground">· {p.short(quotes.value)}</span>}
      </Figure>,
    );
  if (deals)
    list.push(
      <Figure key="deals" label="Open deals" hint={deals.late ? <span className="text-danger-fg">{deals.late} wait for a follow-up</span> : "all followed up"} href="/crm/deals">
        {deals.count} <span className="text-sm font-normal text-muted-foreground">· {p.short(deals.value)}</span>
      </Figure>,
    );
  if (f?.owed)
    list.push(
      <Figure key="owed" className={lastWide} label="My customers owe" hint={f.owed.late ? <span className="text-danger-fg">{p.whole(f.owed.late)} late</span> : "nothing late"} href="/invoices">
        <MoneyWhole value={f.owed.total} currency={currency} />
      </Figure>,
    );
  if (!list.length) return null;
  return <Figures>{list}</Figures>;
}

/** "Late 2 days", "Today", "Tomorrow", "Runs out Sat". */
function dueWords(t: Todo): { label: string; late: boolean } {
  if (t.kind === "quote" && t.until) {
    if (t.late > 0) return { label: "Ran out", late: true };
    const day = new Date(`${t.until}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
    return { label: t.late === 0 ? "Runs out today" : `Runs out ${day}`, late: false };
  }
  if (t.kind === "order") return { label: t.late > 0 ? `${t.late} ${t.late === 1 ? "day" : "days"}` : "Today", late: t.late > 3 };
  if (t.late > 0) return { label: `Late ${t.late} ${t.late === 1 ? "day" : "days"}`, late: true };
  return { label: "Today", late: false };
}

const STAGE_TONE: Record<string, Tone> = {
  new: "neutral",
  contacted: "info",
  requirement: "info",
  sourcing: "pending",
  quoted: "info",
  negotiation: "warning",
};

function rowOf(t: Todo, p: Printers, prices: boolean): TodoRow {
  const amount = prices && t.amount !== undefined ? p.money(t.amount) : "";
  const sub = [t.sub, t.kind === "late" && amount ? `${amount} owed` : amount].filter(Boolean).join(" · ");
  const stage = t.stage ? STAGES.find((s) => s.key === t.stage) : undefined;
  return {
    key: t.key,
    kind: t.kind,
    title: t.title,
    sub,
    chip: stage ? { label: stage.label, tone: STAGE_TONE[stage.key] ?? "neutral" } : t.kind === "quote" ? { label: "Sent", tone: "info" } : undefined,
    due: dueWords(t),
    href: t.href,
    action: t.kind === "order" ? { label: "Make invoice", href: t.href } : undefined,
    taskId: t.taskId,
  };
}

async function Todo({ access, currency }: HomeProps) {
  const list = await todoFor(access);
  const p = printersOf(currency);
  const prices = can(access, "prices.see");
  const lead = can(access, "leads.make");
  const quote = can(access, "quotes.make");
  return (
    <TodoList
      rows={list.map((t) => rowOf(t, p, prices))}
      done={finishTask}
      empty={
        <span className="flex flex-wrap items-center gap-2">
          Nothing waiting for you today.
          {lead && (
            <Button size="xs" variant="outline" nativeButton={false} render={<Link href="/crm/new" />}>
              <Plus /> Lead
            </Button>
          )}
          {quote && (
            <Button size="xs" variant="outline" nativeButton={false} render={<Link href="/quotes/new" />}>
              <Plus /> Quote
            </Button>
          )}
        </span>
      }
    />
  );
}
