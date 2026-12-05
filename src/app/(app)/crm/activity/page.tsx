import { ArrowRightLeft, CalendarCheck, CircleCheck, CirclePlus, FileText, Mail, MessageCircle, Pencil, Phone, StickyNote, UserCheck } from "lucide-react";
import { MentionText } from "@/components/mention-text";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageToolbar } from "@/components/page-toolbar";
import { PAGE_SIZE, Pager, pageParam } from "@/components/pager";
import { Segmented } from "@/components/segmented";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UserAvatar } from "@/components/user-avatar";
import { requireApp } from "@/lib/auth/session";
import { crmFeed, feedPeople } from "@/lib/crm-feed";
import { quietDays } from "@/lib/crm-quiet";
import { dubaiToday } from "@/lib/dates";
import { addDays } from "@/lib/quotation";
import { aedShort, outcomeLabel, REACHED_OUTCOMES, stageLabel, TIMELINE_FILTERS, type CallOutcome, type TimelineFilter } from "@/lib/sales";
import { salesUsers } from "@/lib/sales-data";

export const metadata = { title: "Activity · CRM · Zeronix" };

const ICON: Record<string, typeof Phone> = {
  call: Phone,
  whatsapp: MessageCircle,
  email: Mail,
  meeting: CalendarCheck,
  note: StickyNote,
  stage: ArrowRightLeft,
  created: CirclePlus,
  owner: UserCheck,
  task: CircleCheck,
  change: Pencil,
  system: FileText,
};
const LABEL: Record<string, string> = {
  call: "Call",
  whatsapp: "WhatsApp",
  email: "Email",
  meeting: "Meeting",
  note: "Note",
  stage: "Stage",
  created: "New deal",
  owner: "Owner",
  task: "Follow-up done",
  change: "Changed",
  system: "Update",
};

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
/** Monday of the UAE week a day is in. */
const weekStart = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

/**
 * CRM › Activity: everything the sales team logged and changed (HubSpot-style activity feed), so the admin sees what
 * was actually done on each deal, not only counts. One line per person on top, with the deals that need them now.
 */
export default async function ActivityPage({ searchParams }: PageProps<"/crm/activity">) {
  const { seesAll, user } = await requireApp("crm");
  if (!seesAll) notFound();
  const sp = await searchParams;
  const today = dubaiToday();
  const range = sp.range === "yesterday" || sp.range === "week" ? sp.range : isDay(sp.day) ? "day" : "today";
  const from = range === "yesterday" ? addDays(today, -1) : range === "week" ? weekStart(today) : range === "day" ? (sp.day as string) : today;
  const to = range === "yesterday" ? from : range === "day" ? from : today;
  const show = (TIMELINE_FILTERS.find((f) => f.key === sp.show)?.key ?? "all") as TimelineFilter;
  const people = await salesUsers();
  const userId = people.find((p) => String(p.id) === sp.user)?.id;
  const page = pageParam(sp.page);
  const quiet = await quietDays();

  const [feed, lines] = await Promise.all([crmFeed({ from, to, userId, show }, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }), feedPeople({ from, to, userId }, quiet)]);

  const href = (over: Record<string, string>) => {
    const cur: Record<string, string> = { range: range === "today" || range === "day" ? "" : range, day: range === "day" ? from : "", user: userId ? String(userId) : "", show: show === "all" ? "" : show, ...over };
    const q = new URLSearchParams(Object.entries(cur).filter(([, v]) => v));
    return q.size ? `/crm/activity?${q}` : "/crm/activity";
  };
  const when = (d: Date) =>
    d.toLocaleString("en-GB", { timeZone: "Asia/Dubai", ...(from === to ? {} : { weekday: "short", day: "numeric", month: "short" }), hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const sum = (k: keyof (typeof lines)[number]) => lines.reduce((n, l) => n + (Number(l[k]) || 0), 0);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar title="Activity" meta="Everything the team logged and changed on deals">
        <Segmented
          items={[
            { href: href({ range: "", day: "" }), label: "Today", title: "Today", active: range === "today" },
            { href: href({ range: "yesterday", day: "" }), label: "Yesterday", title: "Yesterday", active: range === "yesterday" },
            { href: href({ range: "week", day: "" }), label: "This week", title: "Monday to today", active: range === "week" },
          ]}
        />
        <form action="/crm/activity" className="flex items-center gap-1.5">
          {userId && <input type="hidden" name="user" value={userId} />}
          {show !== "all" && <input type="hidden" name="show" value={show} />}
          <input type="date" name="day" max={today} defaultValue={range === "day" ? from : ""} aria-label="Pick a day" className="h-7 rounded-md border bg-transparent px-2 text-xs" />
          <button type="submit" className="h-7 rounded-md border px-2 text-xs hover:bg-muted">
            Go
          </button>
        </form>
      </PageToolbar>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table cards>
          <TableHeader>
            <TableRow>
              <TableHead>Person</TableHead>
              <TableHead className="text-right">Deals worked</TableHead>
              <TableHead className="text-right">Calls</TableHead>
              <TableHead className="text-right">WhatsApp · email · meet</TableHead>
              <TableHead className="text-right">Notes</TableHead>
              <TableHead className="text-right">Stage moves · edits</TableHead>
              <TableHead className="text-right">Won</TableHead>
              <TableHead className="text-right" title={`Open deals with no next step, a late one, nothing logged for ${quiet} days, or no value / close date`}>
                Needs attention now
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l) => (
              <TableRow key={l.userId} className={l.userId === userId ? "bg-primary/5" : ""}>
                <TableCell>
                  <Link href={href({ user: l.userId === userId ? "" : String(l.userId), page: "" })} className="flex items-center gap-2 font-medium hover:underline" title={l.userId === userId ? "Show everyone" : `Only ${l.name}`}>
                    <UserAvatar name={l.name} size={24} />
                    <span className="truncate">{l.name}</span>
                  </Link>
                </TableCell>
                <TableCell className={`text-right tabular-nums ${!l.dealsTouched ? "text-amber-700 dark:text-amber-400" : ""}`}>{l.dealsTouched}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {l.calls}
                  {l.calls > 0 && <div className="text-xs text-muted-foreground">{l.reached} talked</div>}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {l.whatsapp} · {l.emails} · {l.meetings}
                </TableCell>
                <TableCell className="text-right tabular-nums">{l.notes}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {l.stageMoves} · {l.changes}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {l.won ? (
                    <>
                      {l.won}
                      <div className="text-xs text-muted-foreground">{aedShort(l.wonValue)}</div>
                    </>
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {l.attention ? (
                    <Link href="/crm/deals?who=all&attention=1" className="font-medium text-red-700 hover:underline dark:text-red-400" title={`${l.noStep} without a next step`}>
                      {l.attention}
                      {l.noStep > 0 && <span className="ml-1 text-xs font-normal">({l.noStep} no step)</span>}
                    </Link>
                  ) : (
                    <span className="text-emerald-700 dark:text-emerald-400">0</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!lines.length && (
              <TableRow>
                <TableCell colSpan={8} className="py-6 text-center text-sm text-muted-foreground">
                  Nothing logged in this period.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {lines.length > 1 && (
        <p className="-mt-1 px-1 text-xs text-muted-foreground">
          Team: {sum("dealsTouched")} {sum("dealsTouched") === 1 ? "deal" : "deals"} worked, {sum("calls")} calls ({sum("reached")} talked), {sum("whatsapp")} WhatsApps, {sum("changes")} edits, {sum("attention")} deals need attention now.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Show" className="flex w-fit rounded-lg border p-0.5 text-xs">
          {TIMELINE_FILTERS.map((f) => (
            <Link key={f.key} href={href({ show: f.key === "all" ? "" : f.key, page: "" })} replace className={`rounded-md px-2.5 py-1 ${f.key === show ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>
              {f.label}
            </Link>
          ))}
        </nav>
        {userId && (
          <Link href={href({ user: "", page: "" })} className="text-xs text-primary hover:underline">
            Showing {people.find((p) => p.id === userId)?.name}: show everyone
          </Link>
        )}
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">{feed.total} entries</span>
      </div>

      <ol className="grid gap-0 overflow-hidden rounded-xl border bg-card">
        {feed.rows.map((r) => {
          const Icon = ICON[r.type] ?? StickyNote;
          return (
            <li key={r.id} className="flex gap-3 border-b px-3 py-2.5 last:border-b-0">
              <span className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ${r.type === "change" ? "bg-sky-500/15 text-sky-700 dark:text-sky-300" : "bg-muted"}`}>
                <Icon className="size-3.5" />
              </span>
              <div className="grid min-w-0 flex-1 gap-0.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  <span className="tabular-nums">{when(r.at)}</span>
                  <span className="font-medium text-foreground">{r.userName || "System"}</span>
                  <span>{LABEL[r.type] ?? r.type}</span>
                  {r.outcome && (
                    <span
                      className={`rounded-full px-1.5 py-px text-[11px] font-medium ${
                        REACHED_OUTCOMES.includes(r.outcome as CallOutcome) ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                      }`}
                    >
                      {outcomeLabel(r.outcome)}
                    </span>
                  )}
                </div>
                <div className="truncate text-sm">
                  {r.dealId ? (
                    <Link href={`/crm/deals/${r.dealId}`} className="font-medium hover:underline">
                      {r.dealTitle}
                    </Link>
                  ) : r.companyId ? (
                    <Link href={`/crm/companies/${r.companyId}`} className="font-medium hover:underline">
                      {r.companyName}
                    </Link>
                  ) : null}
                  {r.dealId && <span className="text-xs text-muted-foreground"> · {stageLabel(r.dealStage)}</span>}
                </div>
                {r.body && r.body !== `${outcomeLabel(r.outcome)}.` && (
                  <div className="line-clamp-4 text-sm whitespace-pre-line text-muted-foreground">
                    <MentionText body={r.body} me={user.id} />
                  </div>
                )}
              </div>
            </li>
          );
        })}
        {!feed.rows.length && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nothing in this period.</li>}
      </ol>
      <Pager path="/crm/activity" params={sp} page={page} total={feed.total} />
    </div>
  );
}
