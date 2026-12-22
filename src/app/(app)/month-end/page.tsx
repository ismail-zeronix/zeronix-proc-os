import { CircleAlert, CircleCheck, CircleDashed, CircleMinus } from "lucide-react";
import Link from "next/link";
import { Progress } from "@/components/ui/progress";
import { Block, Page, PageHead } from "@/components/app/page";
import { StatusPill } from "@/components/app/status-pill";
import { BooksHealth } from "@/components/books-health";
import { EmptyState } from "@/components/empty-state";
import { HomeColumns } from "@/components/home/home-lists";
import { Button } from "@/components/ui/button";
import { requirePage } from "@/lib/access/guard";
import { monthEnd, type StepState } from "@/lib/month-end";
import { companyCurrency } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import { CloseMonth, MonthPicker } from "./month-end-ui";

export const metadata = { title: "Month end" };

const ICONS: Record<StepState, { icon: typeof CircleCheck; tone: string; says: string }> = {
  done: { icon: CircleCheck, tone: "text-success-fg", says: "Done" },
  open: { icon: CircleAlert, tone: "text-warning-fg", says: "Open" },
  look: { icon: CircleDashed, tone: "text-muted-foreground", says: "Look at it yourself" },
  none: { icon: CircleMinus, tone: "text-muted-foreground", says: "Nothing to do" },
};

/** What to finish before a month is closed, worked out from the books, and the button that closes it. */
export default async function MonthEndPage({ searchParams }: PageProps<"/month-end">) {
  const access = await requirePage("books.edit");
  const asked = (await searchParams).month;
  const [m, currency] = await Promise.all([monthEnd(access, typeof asked === "string" ? asked : undefined), companyCurrency()]);
  if (!m) {
    return (
      <Page>
        <PageHead title="Month end" />
        <EmptyState
          title="The books have not started yet"
          hint="Choose the day they start, and the first month shows here."
          action={
            <Button size="sm" nativeButton={false} render={<Link href="/journals/opening" />}>
              Start of the books
            </Button>
          }
        />
      </Page>
    );
  }
  const open = m.steps.filter((s) => s.state === "open");
  return (
    <Page>
      <PageHead
        title={
          <>
            Month end {m.closed ? <StatusPill tone="success">Closed</StatusPill> : !m.over ? <StatusPill tone="neutral">Still running</StatusPill> : open.length ? <StatusPill tone="warning">{open.length} open</StatusPill> : <StatusPill tone="info">Ready to close</StatusPill>}
          </>
        }
        hint={m.lockDate ? `Books closed up to ${longDay(m.lockDate)}` : "No month is closed yet"}
      >
        <MonthPicker value={m.month} months={m.months} />
        {m.over && !m.closed && <CloseMonth label={m.label} to={m.to} open={open.map((s) => s.title)} alsoCloses={m.alsoCloses} />}
        {m.closed && (
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/settings/accounting" />}>
            Open it again
          </Button>
        )}
      </PageHead>
      <HomeColumns
        main={
          <Block title={m.label} hint={m.over ? "from top to bottom" : `runs until ${longDay(m.to)}`} flush>
            <div className="flex items-center gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
              <Progress value={m.steps.length - open.length} max={m.steps.length} label={`${m.steps.length - open.length} of ${m.steps.length} steps done`} tone={open.length ? "brand" : "good"} className="max-w-48" />
              <span className="tabular-nums">{m.steps.length - open.length} of {m.steps.length} done</span>
            </div>
            <ol className="divide-y">
              {m.steps.map((s) => {
                const i = ICONS[s.state];
                return (
                  <li key={s.key} className="flex items-center gap-2.5 px-3 py-2">
                    <i.icon className={`size-4 shrink-0 ${i.tone}`} aria-label={i.says} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-heading">{s.title}</span>
                      <span className="block text-xs text-muted-foreground">{s.hint}</span>
                    </span>
                    {s.action && (
                      <Button size="sm" variant={s.state === "open" ? "outline" : "ghost"} className="shrink-0" nativeButton={false} render={<Link href={s.action.href} />}>
                        {s.action.label}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ol>
          </Block>
        }
        side={<BooksHealth checks={m.checks} currency={currency} hint="checked now" />}
      />
    </Page>
  );
}
