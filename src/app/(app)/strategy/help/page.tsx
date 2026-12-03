import { CalendarCheck, CheckSquare, Flag, Gauge, ListChecks, Plus, Settings2, Target } from "lucide-react";
import Link from "next/link";
import { PageToolbar } from "@/components/page-toolbar";
import { requireStrategy } from "@/lib/strategy/access";
import { MIN_BASIS, ORDER_INVOICE_SHARE, QUOTE_WIN_FALLBACK } from "@/lib/strategy/forecast";

export const metadata = { title: "How it works · Zeronix Strategy" };

const pct = (n: number) => `${Math.round(n * 100)}%`;

/** One topic of the guide: a small card with an icon and a heading. Cards flow in columns so none leaves a gap. */
function Card({ icon: Icon, title, children }: { icon: React.ComponentType<{ className?: string }>; title: string; children: React.ReactNode }) {
  return (
    <section className="mb-3 grid break-inside-avoid gap-1.5 rounded-xl border bg-card p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 text-muted-foreground" />
        {title}
      </h2>
      {children}
    </section>
  );
}

/** How Strategy works, in plain words: the three levels, each page, how progress is counted, and a weekly routine. */
export default async function HelpPage() {
  await requireStrategy();
  const a = "font-medium underline underline-offset-2";
  const list = "grid list-disc gap-1 pl-4 marker:text-muted-foreground";
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 text-sm leading-normal">
      <PageToolbar title="How it works" />

      <div className="grid gap-3 rounded-xl border bg-card p-4">
        <p>
          One private place for the founders to see <strong>what we agreed to do</strong>, <strong>who is doing it</strong> and <strong>how far it has got</strong>, next to <strong>how the business is doing</strong>. Only founders see it: admins, and people an admin marks as Founder
          in Admin › Users. Staff never see it, and it sends no notifications.
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          {[
            ["Plan", "A goal for the year, such as Financial Management. One founder is mainly responsible for it."],
            ["Task", "A piece of work in the plan, such as “Establish monthly profitability reporting”. A person responsible (or more), a deadline, optional helpers."],
            ["Subtask", "One step of a task, such as “Reconcile sales records”. It is the task's person's unless you give it to someone else."],
          ].map(([t, d], n) => (
            <div key={t} className="rounded-lg bg-muted/50 p-3">
              <div className="text-xs font-medium text-muted-foreground">Level {n + 1}</div>
              <div className="font-semibold">{t}</div>
              <p className="text-muted-foreground">{d}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="columns-1 gap-3 lg:columns-2">
        <Card icon={Target} title="The pages">
          <ul className={list}>
            <li>
              <Link href="/strategy" className={a}>
                Plans
              </Link>
              : the numbers at the top, one card per plan with its progress bar, the next deadlines and each founder&apos;s progress. The charts appear once work has been finished. Every number you can click opens the list behind it.
            </li>
            <li>
              <strong>A plan</strong> shows its tasks as a tree: the arrow opens a task&apos;s subtasks, and you can tick either.
            </li>
            <li>
              <Link href="/strategy/tasks" className={a}>
                My tasks
              </Link>
              : everything you are responsible for, soonest deadline first, 25 to a page. Change the filters to see another founder&apos;s work, everyone&apos;s, or only what is overdue, blocked or waiting for review.
            </li>
            <li>
              <Link href="/strategy/pulse" className={a}>
                Pulse
              </Link>
              : how the business is doing, read from Accounts, CRM and Sales.
            </li>
            <li>
              <Link href="/strategy/settings" className={a}>
                Settings
              </Link>
              : the monthly sales target, the plan file import, the templates and the KPIs.
            </li>
          </ul>
        </Card>

        <Card icon={Plus} title="Adding work">
          <ul className={list}>
            <li>
              <strong>Add plan</strong> is on the Plans page, <strong>Add task</strong> on a plan, and the subtask box on a task: type the step and press Enter.
            </li>
            <li>
              Pick a <strong>category</strong> and its usual steps can be added for you: a plan gets them as tasks, a task as subtasks. Change them in Settings › Templates.
            </li>
            <li>
              <strong>Comments</strong> go on the plan or task. The history underneath records every change of person, deadline and status. Removing something takes it off the pages but keeps its history.
            </li>
          </ul>
        </Card>

        <Card icon={CheckSquare} title="Finishing work">
          <ul className={list}>
            <li>Tick the box when it is done. When every subtask is ticked, the task is done by itself; if one opens again, the task goes back to in progress.</li>
            <li>
              <strong>Blocked</strong>, <strong>On hold</strong> and <strong>Cancelled</strong> ask for one line on why. On hold and cancelled work leaves the count.
            </li>
            <li>
              <strong>Review</strong>: set a reviewer on important work. When someone else marks it done it waits as “Waiting for review” until the reviewer confirms it or sends it back. It counts as done only once confirmed.
            </li>
            <li>
              <strong>Evidence and attachments</strong>: proof it was done (a signed document, a screenshot, a report) and other files. They stay inside Strategy, never in the Files app.
            </li>
          </ul>
        </Card>

        <Card icon={Flag} title="How progress is counted">
          <ul className={list}>
            <li>Progress is worked out, never typed in: the share of the smallest pieces of work that are done (the subtasks, and tasks that have no subtasks).</li>
            <li>A plan&apos;s bar counts the work under it; Overall completion counts all of it. Cancelled and on-hold work is left out; overdue and blocked work still counts.</li>
            <li>The task tiles (completed, pending, overdue, blocked) count tasks, not subtasks.</li>
            <li>A founder&apos;s progress counts the work they are mainly responsible for, so nothing is counted twice.</li>
          </ul>
        </Card>

        <Card icon={Gauge} title="Pulse: how the business is doing">
          <p className="text-muted-foreground">Pulse reads the other apps and never changes them. Sales are invoices before VAT less credit notes, the same figure as Accounts.</p>
          <ul className={list}>
            <li>
              <strong>The tiles</strong> compare this month so far with the same days of last month. Profit comes from the ledger, for the last full month.
            </li>
            <li>
              <strong>Forecast for next month</strong>: orders not yet invoiced (× {pct(ORDER_INVOICE_SHARE)}), quotes waiting for an answer (× our quote win rate), and open deals with no quote yet (× a chance by stage and timing). With three months of sales, half of it is the average
              of the last three months.
            </li>
            <li>
              Rates come from our own records once there are {MIN_BASIS} cases; until then a stated assumption is used (quote win rate {pct(QUOTE_WIN_FALLBACK)}) and the page says so.
            </li>
            <li>
              <strong>What to push</strong> turns the gap to the monthly target into how many more quotes and calls, then lists the quickest wins.
            </li>
            <li>
              <strong>Eazytime</strong> is billed yearly: invoice lines containing the word set in Settings count. MRR is the yearly fees ÷ 12.
            </li>
            <li>
              <strong>Goals &amp; KPIs</strong> show a live value where the portal has the data, and “Not measured” where it does not. Never a made-up zero.
            </li>
            <li>Every few hours the month is saved; when it ends it is frozen, and Pulse shows how each saved forecast compared with what came in.</li>
          </ul>
        </Card>

        <Card icon={CalendarCheck} title="A simple routine">
          <ul className={list}>
            <li>
              <strong>Monday, 5 minutes:</strong> each founder opens My tasks, ticks what is done and fixes any deadline that moved. Look at Pulse together: what to push this week.
            </li>
            <li>
              <strong>Start of each month:</strong> look at the Plans page and the overdue tasks; read Pulse for the month that ended and adjust the target if needed.
            </li>
          </ul>
        </Card>

        <Card icon={ListChecks} title="Quick links">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Link href="/strategy/tasks?due=overdue&who=all" className={a}>
              Overdue work
            </Link>
            <Link href="/strategy/tasks?status=review&who=all" className={a}>
              Waiting for review
            </Link>
            <Link href="/strategy/tasks?status=blocked&who=all" className={a}>
              Blocked
            </Link>
            <Link href="/strategy/settings" className={a}>
              <Settings2 className="mr-1 inline size-3.5" />
              Templates and KPIs
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
