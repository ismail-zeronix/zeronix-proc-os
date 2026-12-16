import { eq } from "drizzle-orm";
import {
  ArrowRightLeft,
  Building2,
  CalendarCheck,
  CircleCheck,
  CirclePlus,
  FileText,
  FolderKanban,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  StickyNote,
  User,
  UserCheck,
} from "lucide-react";
import Link from "next/link";
import { AppLink } from "@/components/app-link";
import { MentionText } from "@/components/mention-text";
import { BackButton } from "@/components/back-button";
import { notFound } from "next/navigation";
import { AssignPopover } from "@/components/assign-popover";
import { TempBadge } from "@/components/sales-bits";
import { StageMenu } from "@/components/stage-menu";
import { TaskDialog, TaskItem } from "@/components/task-ui";
import { InvoiceStateBadge, OrderStatusBadge } from "@/components/order-bits";
import { EditCustomerButton } from "@/components/party-pickers";
import { Button } from "@/components/ui/button";
import { RecordChat } from "@/components/chat/record-chat";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { db, schema } from "@/db";
import { requireApp } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { dayLabel } from "@/lib/dates";
import { ago } from "@/lib/format";
import { aed, daysSince, isLeadStage, isOpen, outcomeLabel, REACHED_OUTCOMES, TALK_TYPES, TIMELINE_FILTERS, type CallOutcome, type TimelineFilter } from "@/lib/sales";
import { workHours } from "@/lib/attendance-data";
import { contactsOfCompany, dealActivities, dealTasks, getDeal, salesUsers } from "@/lib/sales-data";
import { listOrders } from "@/lib/orders-data";
import { projectOfDeal, projectTypes } from "@/lib/projects-data";
import { quoteLines, quotesOfDeal } from "@/lib/quotes-data";
import { type TaskRow } from "@/lib/tasks";
import { DealQuotes } from "./deal-quotes";
import { ActivityForm, ChecklistPanel, DeleteDealButton, KindPanel, RequirementPanel } from "./deal-panels";
import { EditDealButton, NextStepCard } from "./deal-top";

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
  created: "Created",
  owner: "Owner",
  task: "Follow-up",
  change: "Changed",
  system: "Update",
};

export async function generateMetadata({ params }: PageProps<"/crm/deals/[id]">) {
  const deal = await getDeal(Number((await params).id), viewerOf(await requireApp("crm"))).catch(() => null);
  return { title: `${deal?.title ?? "Deal"} · Zeronix CRM` };
}

const TABS = ["timeline", "quote", "requirement", "chat"];
/** Old links (?tab=check, ?tab=details) land on the tab that now holds them. */
const OLD_TABS: Record<string, string> = { check: "requirement", details: "timeline" };

export default async function DealPage({ params, searchParams }: PageProps<"/crm/deals/[id]">) {
  const access = await requireApp("crm");
  const { user, apps, seesAll } = access;
  const sp = await searchParams;
  const tabParam = typeof sp.tab === "string" ? (OLD_TABS[sp.tab] ?? sp.tab) : "";
  const askedShow = TIMELINE_FILTERS.find((f) => f.key === sp.show)?.key;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const deal = await getDeal(id, viewerOf(access));
  if (!deal) notFound();

  const [activities, tasks, contacts, users, company, contact, quotes, orders, project, types, hours] = await Promise.all([
    dealActivities(id),
    dealTasks(id),
    contactsOfCompany(deal.companyId),
    salesUsers(),
    db.select().from(schema.companies).where(eq(schema.companies.id, deal.companyId)).then((r) => r[0]),
    deal.contactId ? db.select().from(schema.contacts).where(eq(schema.contacts.id, deal.contactId)).then((r) => r[0]) : Promise.resolve(null),
    quotesOfDeal(id),
    listOrders(viewerOf(access), { dealId: id }),
    projectOfDeal(id),
    projectTypes(),
    workHours(),
  ]);
  const lines = quotes[0] ? await quoteLines(quotes[0].id) : [];
  const openTasks = tasks.filter((t) => t.status === "open") as TaskRow[];
  const canMail = apps.includes("mail");
  // quote and order numbers named in an activity become links to their records in Sales
  const docs = new Map<string, string>([...quotes.map((q) => [q.number, `/sales/quotes/${q.id}`] as const), ...orders.map((o) => [o.number, `/sales/orders/${o.id}`] as const)]);
  const docsIn = (body: string) =>
    apps.includes("sales") ? [...new Set(body.match(/Z(?:Q|SO)-\d{4}-\d{3,}/g) ?? [])].flatMap((n) => (docs.has(n) ? [{ number: n, href: docs.get(n)! }] : [])) : [];
  const canDelete = user.role === "admin" || deal.assignees.some((a) => a.id === user.id);
  const mailTo = contact?.email ? `/mail/compose?to=${encodeURIComponent(contact.email)}&deal=${deal.id}&subject=${encodeURIComponent(deal.title)}` : "";
  const meta = "inline-flex items-center gap-1.5 [&_svg]:size-3.5 [&_svg]:shrink-0";
  const open = isOpen(deal.stage);
  // conversations first; a deal with none yet opens on everything, so the timeline is never blank by default
  const show: TimelineFilter = askedShow ?? (activities.some((a) => (TALK_TYPES as readonly string[]).includes(a.type)) ? "talk" : "all");
  const filter = TIMELINE_FILTERS.find((f) => f.key === show)!;
  const shown = filter.types ? activities.filter((a) => filter.types!.includes(a.type)) : activities;
  const countOf = (f: (typeof TIMELINE_FILTERS)[number]) => (f.types ? activities.filter((a) => f.types!.includes(a.type)).length : activities.length);
  const showHref = (k: string) => `/crm/deals/${deal.id}?${new URLSearchParams({ ...(tabParam ? { tab: tabParam } : {}), show: k })}`;
  const fact = "flex items-baseline justify-between gap-3 py-1 text-sm";

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BackButton fallback={isLeadStage(deal.stage) ? "/crm/leads" : "/crm/deals"} />
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight" title={deal.title}>
          {deal.title}
        </h1>
        <TempBadge checks={deal.checks} />
        <AssignPopover dealId={deal.id} assignees={deal.assignees} users={users} size={28} max={4} readOnly={!seesAll} />
        {canMail && mailTo && (
          <Button variant="outline" size="icon-sm" nativeButton={false} render={<Link href={mailTo} />} aria-label="Write an email to the contact" title="Write an email to the contact">
            <Mail />
          </Button>
        )}
        {canDelete && <DeleteDealButton dealId={deal.id} title={deal.title} />}
      </div>

      <StageMenu dealId={deal.id} stage={deal.stage} variant="path" days={daysSince(deal.stageChangedAt)} label="Deal stage" />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-muted-foreground">
        <Link href={`/crm/companies/${deal.companyId}`} className={`${meta} font-medium text-foreground hover:underline`} title="Company">
          <Building2 /> {deal.companyName}
        </Link>
        <EditCustomerButton id={deal.companyId} className="-ml-3" />
        {contact ? (
          <span className={meta} title="Primary contact">
            <User /> {contact.name}
            {contact.jobTitle ? ` · ${contact.jobTitle}` : ""}
          </span>
        ) : (
          <span className={`${meta} text-amber-700 dark:text-amber-400`} title="Pick the primary contact in the deal details">
            <User /> No primary contact
          </span>
        )}
        {deal.stage === "lost" && deal.lostReason && <span className="font-medium text-destructive">Lost: {deal.lostReason}</span>}
        {project &&
          (apps.includes("projects") ? (
            <AppLink href={`/projects/list/${project.id}`} className={`${meta} font-medium text-foreground hover:underline`} title="Open the project">
              <FolderKanban /> {project.number}
            </AppLink>
          ) : (
            <span className={meta} title="Project">
              <FolderKanban /> {project.number}
            </span>
          ))}
        {orders.map((o) => (
          <AppLink key={o.id} href={`/sales/orders/${o.id}`} can={apps.includes("sales")} className="inline-flex items-center gap-1.5 hover:text-foreground" title="Sales order">
            <span className="font-mono font-medium text-foreground hover:underline">{o.number}</span>
            <OrderStatusBadge status={o.status} />
            {o.invoice && <InvoiceStateBadge state={o.invoice.state} />}
          </AppLink>
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 gap-3">
          {open && <NextStepCard dealId={deal.id} nextStep={deal.nextStep} followUpAt={deal.followUpAt?.toISOString() ?? null} hours={hours} />}
          <section className="rounded-xl border bg-card p-3">
            <Tabs defaultValue={TABS.includes(tabParam) ? tabParam : "timeline"}>
              <TabsList>
                <TabsTrigger value="timeline">Activity</TabsTrigger>
                <TabsTrigger value="quote">Quotes ({quotes.length})</TabsTrigger>
                <TabsTrigger value="requirement">Requirement</TabsTrigger>
                <TabsTrigger value="chat">Chat</TabsTrigger>
              </TabsList>
              <TabsContent value="timeline" className="grid gap-3 pt-1">
                <ActivityForm dealId={deal.id} canAssign={seesAll} assigneeIds={deal.assignees.map((a) => a.id)} stage={deal.stage} followUpAt={deal.followUpAt?.toISOString() ?? null} hours={hours} />
                <nav aria-label="Show" className="flex w-fit rounded-lg border p-0.5 text-xs">
                  {TIMELINE_FILTERS.map((f) => (
                    <Link
                      key={f.key}
                      href={showHref(f.key)}
                      replace
                      scroll={false}
                      className={`rounded-md px-2.5 py-1 ${f.key === show ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
                    >
                      {f.label} <span className="opacity-70">{countOf(f)}</span>
                    </Link>
                  ))}
                </nav>
                <ol className="grid max-h-[calc(100svh-var(--mobile-nav-h)-22rem)] min-h-40 content-start gap-2.5 overflow-y-auto border-t pt-3">
                  {shown.map((a) => {
                    const Icon = ICON[a.type] ?? StickyNote;
                    return (
                      <li key={a.id} className="flex gap-2.5">
                        <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full ${a.type === "change" ? "bg-sky-500/15 text-sky-700 dark:text-sky-300" : "bg-muted"}`}>
                          <Icon className="size-3" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs text-muted-foreground">
                            <span className="font-medium text-foreground">{LABEL[a.type] ?? a.type}</span>
                            {a.outcome && (
                              <span
                                className={`ml-1.5 rounded-full px-1.5 py-px text-[11px] font-medium ${
                                  REACHED_OUTCOMES.includes(a.outcome as CallOutcome) ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                                }`}
                              >
                                {outcomeLabel(a.outcome)}
                              </span>
                            )}
                            {a.userName && ` · ${a.userName}`} · {ago(a.at)}
                          </div>
                          {a.body !== `${outcomeLabel(a.outcome)}.` && (
                            <div className="text-sm whitespace-pre-line">
                              <MentionText body={a.body} me={user.id} />
                            </div>
                          )}
                          {docsIn(a.body).length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              {docsIn(a.body).map((d) => (
                                <AppLink key={d.href} href={d.href} className="rounded-sm border px-1.5 py-0.5 font-mono text-[11px] hover:bg-muted">
                                  {d.number}
                                </AppLink>
                              ))}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                  {!shown.length && <li className="text-sm text-muted-foreground">{activities.length ? `Nothing under ${filter.label.toLowerCase()} yet.` : "Nothing logged yet."}</li>}
                </ol>
              </TabsContent>
              <TabsContent value="quote" className="pt-1">
                <DealQuotes dealId={deal.id} quotes={quotes} lines={lines} project={project} canAccounts={apps.includes("sales")} canProjects={apps.includes("projects")} />
              </TabsContent>
              <TabsContent value="requirement" className="grid gap-4 pt-1">
                <RequirementPanel dealId={deal.id} requirement={deal.requirement} />
                <div className="border-t pt-3">
                  <h2 className="mb-2 text-sm font-medium">Qualification</h2>
                  <ChecklistPanel dealId={deal.id} checks={deal.checks} />
                </div>
              </TabsContent>
              <TabsContent value="chat" className="pt-1">
                <RecordChat dealId={id} me={{ id: user.id, name: user.name, isAdmin: user.role === "admin" }} />
              </TabsContent>
            </Tabs>
          </section>
        </div>

        <aside className="grid gap-3">
          <section className="rounded-xl border bg-card p-3">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-sm font-medium">Key facts</h2>
              <EditDealButton
                deal={{ id: deal.id, title: deal.title, valueAed: deal.valueAed, expectedClose: deal.expectedClose, source: deal.source, contactId: deal.contactId }}
                contacts={contacts}
              >
                <KindPanel dealId={deal.id} kind={deal.kind} projectType={project?.typeKey ?? ""} projectTypes={types.map((t) => ({ key: t.key, label: t.label }))} />
              </EditDealButton>
            </div>
            <dl className="divide-y">
              <div className={fact}>
                <dt className="text-muted-foreground">Value</dt>
                <dd className={`font-medium tabular-nums ${!deal.valueAed && open ? "text-amber-700 dark:text-amber-400" : ""}`}>{deal.valueAed ? aed(deal.valueAed) : "Not set"}</dd>
              </div>
              <div className={fact}>
                <dt className="text-muted-foreground">Expected close</dt>
                <dd className={!deal.expectedClose && open ? "text-amber-700 dark:text-amber-400" : ""}>{deal.expectedClose ? dayLabel(deal.expectedClose) : "Not set"}</dd>
              </div>
              <div className={fact}>
                <dt className="text-muted-foreground">Owner</dt>
                <dd className="truncate">{deal.ownerName || "No owner"}</dd>
              </div>
              <div className={fact}>
                <dt className="text-muted-foreground">Source</dt>
                <dd className="truncate">{deal.source || "Not sure"}</dd>
              </div>
              <div className={fact}>
                <dt className="text-muted-foreground">Kind</dt>
                <dd>{deal.kind === "project" ? "Project" : "Product"}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border bg-card p-3">
            <h2 className="mb-1.5 text-sm font-medium">Contact</h2>
            {contact ? (
              <div className="grid gap-1.5 text-sm">
                <div>
                  <div className="font-medium">
                    {contact.name}
                    {contact.isDecisionMaker && <span className="ml-2 text-xs font-normal text-muted-foreground">decision maker</span>}
                  </div>
                  {contact.jobTitle && <div className="text-xs text-muted-foreground">{contact.jobTitle}</div>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {contact.phone && (
                    <Button variant="outline" size="sm" nativeButton={false} render={<a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} />} title={contact.phone}>
                      <Phone /> Call
                    </Button>
                  )}
                  {(contact.whatsapp || contact.phone) && (
                    <Button variant="outline" size="sm" nativeButton={false} render={<a href={`https://wa.me/${(contact.whatsapp || contact.phone).replace(/\D/g, "")}`} target="_blank" rel="noreferrer" />} title="Open WhatsApp">
                      <MessageCircle /> WhatsApp
                    </Button>
                  )}
                  {contact.email && canMail && (
                    <Button variant="outline" size="sm" nativeButton={false} render={<Link href={mailTo} />} title={contact.email}>
                      <Mail /> Email
                    </Button>
                  )}
                </div>
                {contact.email && <div className="truncate text-xs text-muted-foreground">{contact.email}</div>}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No contact person. Pick one in the deal details (pencil above), or add one on the company page.</p>
            )}
            {company && (company.emirate || company.industry || company.website) && (
              <div className="mt-2 grid gap-1 border-t pt-2 text-xs text-muted-foreground">
                {(company.emirate || company.industry) && (
                  <span className={meta}>
                    <MapPin /> {[company.emirate, company.industry].filter(Boolean).join(" · ")}
                  </span>
                )}
                {company.website && (
                  <span className={meta}>
                    <Globe /> {company.website}
                  </span>
                )}
              </div>
            )}
          </section>

          <section className="rounded-xl border bg-card p-3">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-sm font-medium">
                Tasks <span className="font-normal text-muted-foreground">({openTasks.length})</span>
              </h2>
              <TaskDialog
                related={{ type: "deal", id: deal.id }}
                people={user.role === "admin" ? users : undefined}
                trigger={
                  <Button variant="ghost" size="icon-sm" aria-label="Add a task" title="Add a task">
                    <Plus />
                  </Button>
                }
              />
            </div>
            <div className="grid gap-0.5">
              {openTasks.map((t) => (
                <TaskItem key={t.id} task={t} hideRelated showAssignee={t.assignedTo !== user.id} />
              ))}
              {!openTasks.length && <p className="px-2 py-1 text-xs text-muted-foreground">No tasks. The deal&apos;s next step is in the card at the top.</p>}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
