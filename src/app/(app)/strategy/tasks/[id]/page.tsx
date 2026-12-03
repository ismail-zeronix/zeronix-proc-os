import { ChevronDown, Pencil } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { PageToolbar } from "@/components/page-toolbar";
import { Button } from "@/components/ui/button";
import { dubaiToday } from "@/lib/dates";
import { currentOrgId } from "@/lib/org";
import { requireStrategy } from "@/lib/strategy/access";
import { allItems, founders, itemEvents, itemFiles, listTemplates, peopleById } from "@/lib/strategy/data";
import { dayText, PRIORITY_LABEL } from "@/lib/strategy/model";
import { isOverdue, rollup } from "@/lib/strategy/progress";
import { DoneBox, ItemDialog, ItemMoreMenu, QuickSubtask, ReviewButtons, StatusMenu } from "../../item-forms";
import { Activity, Facts, FilesSection, Notes } from "../../item-parts";
import { Due, ExecBar, Section, StatusBadge } from "../../strategy-ui";

export const metadata = { title: "Task · Zeronix Strategy" };

/** One task: who does it and by when, its subtasks as a checklist, evidence, comments and history. */
export default async function TaskPage({ params }: PageProps<"/strategy/tasks/[id]">) {
  const access = await requireStrategy();
  const orgId = await currentOrgId();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const items = await allItems(orgId);
  const task = items.find((i) => i.id === id);
  if (!task || task.kind !== "task") notFound();
  const plan = items.find((i) => i.id === task.parentId);
  const today = dubaiToday();
  const [people, templates, events, files] = await Promise.all([founders(orgId), listTemplates(orgId), itemEvents(orgId, task.id), itemFiles(orgId, task.id)]);
  const subs = items.filter((i) => i.parentId === task.id);
  const names = await peopleById([task.ownerId, task.reviewerId, ...task.coOwners, ...task.contributors, ...subs.map((s) => s.ownOwnerId)].filter((x): x is number => x != null));
  const nameOf = (uid: number | null) => (uid == null ? "Nobody yet" : (names.get(uid) ?? "Former user"));
  const tOptions = templates.map((t) => ({ key: t.key, label: t.label, steps: t.steps, enabled: t.enabled }));
  const back = plan ? `/strategy/plans/${plan.id}` : "/strategy";
  const roll = rollup(items);

  const facts: [string, React.ReactNode][] = [
    ["Plan", plan ? <Link key="p" href={back} className="hover:underline">{plan.title}</Link> : "-"],
    ["Responsible", [task.ownerId, ...task.coOwners].map(nameOf).join(", ")],
    ["Deadline", <Due key="d" day={task.dueDate} overdue={isOverdue(task, today)} />],
    ["Start", task.startDate ? dayText(task.startDate) : "-"],
    ["Priority", PRIORITY_LABEL[task.priority]],
    ["Category", templates.find((t) => t.key === task.category)?.label ?? "None"],
  ];
  if (task.contributors.length) facts.push(["Contributors", task.contributors.map(nameOf).join(", ")]);
  if (task.reviewerId) facts.push(["Reviewer", nameOf(task.reviewerId)]);
  if (task.ownerRoleKey && !["STR", "COM", "SW"].includes(task.ownerRoleKey)) facts.push(["Role", `${task.ownerRoleKey} (interim until hired)`]);

  return (
    <div className="grid min-w-0 max-w-5xl grid-cols-1 gap-3">
      <PageToolbar
        title={
          <span className="flex items-center gap-1">
            <BackButton fallback={back} />
            {task.title}
          </span>
        }
      >
        <StatusMenu
          id={task.id}
          status={task.status}
          trigger={
            <Button size="sm" variant="outline">
              <StatusBadge status={task.status} /> <ChevronDown />
            </Button>
          }
        />
        <ItemDialog
          kind="task"
          item={task}
          people={people}
          templates={tOptions}
          trigger={
            <Button size="sm" variant="outline">
              <Pencil /> Edit
            </Button>
          }
        />
        <ItemMoreMenu id={task.id} title={task.title} kind="task" afterRemove={back} />
      </PageToolbar>

      {task.status === "review" && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-violet-300 bg-violet-50 p-3 text-sm dark:border-violet-900 dark:bg-violet-950/40">
          <span className="flex-1">Marked done. Waiting for {nameOf(task.reviewerId)} to confirm it.</span>
          {task.reviewerId === access.user.id && <ReviewButtons id={task.id} />}
        </div>
      )}
      {task.statusReason && task.status !== "review" && <p className="rounded-xl border bg-card p-3 text-sm">Status note: {task.statusReason}</p>}

      <section className="grid gap-3 rounded-xl border bg-card p-4">
        <Facts rows={facts} />
        {task.description && <p className="text-sm text-muted-foreground whitespace-pre-wrap">{task.description}</p>}
        {task.acceptance && (
          <p className="text-sm">
            <span className="text-muted-foreground">Done means: </span>
            {task.acceptance}
          </p>
        )}
      </section>

      <Section title="Subtasks" hint={subs.length ? `${subs.filter((s) => s.status === "done").length} of ${subs.length} done` : "Break the task into steps"} action={subs.length ? <ExecBar exec={roll.get(task.id)} /> : undefined}>
        {subs.length > 0 && (
          <ul className="divide-y">
            {subs.map((s, n) => (
              <li key={s.id} className="flex items-start gap-2 py-2">
                <span className="pt-0.5">
                  <DoneBox id={s.id} status={s.status} label={s.title} />
                </span>
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <span className={`text-sm ${s.status === "done" || s.status === "cancelled" ? "text-muted-foreground line-through" : ""}`}>{s.title}</span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                    <span>{s.ownOwnerId == null ? nameOf(task.ownerId) : nameOf(s.ownOwnerId)}</span>
                    {s.dueDate && <Due day={s.dueDate} overdue={isOverdue(s, today)} />}
                    {!["not_started", "done"].includes(s.status) && <StatusBadge status={s.status} reason={s.statusReason} />}
                  </span>
                  {s.notes && <span className="line-clamp-3 text-xs whitespace-pre-line text-muted-foreground">{s.notes}</span>}
                </div>
                <StatusMenu id={s.id} status={s.status} trigger={<Button size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label={`Status of ${s.title}`}><ChevronDown /></Button>} />
                <ItemDialog
                  kind="subtask"
                  item={{ ...s, ownerId: s.ownOwnerId }}
                  people={people}
                  templates={tOptions}
                  taskOwnerName={nameOf(task.ownerId)}
                  trigger={
                    <Button size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label={`Edit ${s.title}`}>
                      <Pencil />
                    </Button>
                  }
                />
                <ItemMoreMenu id={s.id} title={s.title} kind="subtask" first={n === 0} last={n === subs.length - 1} />
              </li>
            ))}
          </ul>
        )}
        <QuickSubtask taskId={task.id} />
      </Section>

      {task.notes.trim() && (
        <Section title="Notes">
          <Notes text={task.notes} />
        </Section>
      )}
      <FilesSection itemId={task.id} files={files} evidence />
      <Activity itemId={task.id} events={events} />
    </div>
  );
}
