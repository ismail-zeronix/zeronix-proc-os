import { ChevronDown, Pencil, Plus } from "lucide-react";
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
import { DoneBox, ItemDialog, ItemMoreMenu, StatusMenu } from "../../item-forms";
import { Activity, Facts, FilesSection, Notes } from "../../item-parts";
import { Due, ExecBar, PriorityTag, Section, StatusBadge } from "../../strategy-ui";
import { SubtaskRows } from "../../task-tree";
import { TreeRow } from "../../tree-row";

export const metadata = { title: "Plan · Zeronix Strategy" };

/** One plan: what it is, who is responsible, how far it has got, and its tasks. */
export default async function PlanPage({ params }: PageProps<"/strategy/plans/[id]">) {
  await requireStrategy();
  const orgId = await currentOrgId();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const items = await allItems(orgId);
  const plan = items.find((i) => i.id === id);
  if (!plan) notFound();
  if (plan.kind !== "plan") notFound();
  const today = dubaiToday();
  const [people, templates, events, files] = await Promise.all([founders(orgId), listTemplates(orgId), itemEvents(orgId, plan.id), itemFiles(orgId, plan.id)]);
  const tasks = items.filter((i) => i.parentId === plan.id);
  const subsOf = (taskId: number) => items.filter((i) => i.parentId === taskId);
  const roll = rollup(items);
  const names = await peopleById(items.flatMap((i) => [i.ownerId, ...i.coOwners]).filter((x): x is number => x != null));
  const nameOf = (uid: number | null) => (uid == null ? "Nobody yet" : (names.get(uid) ?? "Former user"));
  const tOptions = templates.map((t) => ({ key: t.key, label: t.label, steps: t.steps, enabled: t.enabled }));
  const catLabel = (k: string) => templates.find((t) => t.key === k)?.label ?? (k || "None");
  const open = tasks.filter((t) => !["done", "cancelled", "deferred"].includes(t.status));
  const closed = tasks.filter((t) => !open.includes(t));

  const row = (t: (typeof tasks)[number], n: number, list: typeof tasks, openTree: boolean) => {
    const subs = subsOf(t.id);
    const subsDone = subs.filter((s) => s.status === "done").length;
    return (
      <TreeRow
        key={t.id}
        label={t.title}
        count={subs.length}
        defaultOpen={openTree}
        head={
          <>
        <DoneBox id={t.id} status={t.status} label={t.title} reviewer={t.reviewerId != null} />
        <Link href={`/strategy/tasks/${t.id}`} className="grid min-w-0 flex-1 gap-0.5">
          <span className={`truncate text-sm font-medium hover:underline ${t.status === "done" || t.status === "cancelled" ? "text-muted-foreground line-through" : ""}`}>{t.title}</span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            <span>{[t.ownerId, ...t.coOwners].map((u) => nameOf(u)).join(", ")}</span>
            <Due day={t.dueDate} overdue={isOverdue(t, today)} />
            {subs.length > 0 && (
              <span>
                {subsDone}/{subs.length} subtasks
              </span>
            )}
          </span>
        </Link>
        <PriorityTag priority={t.priority} />
        {!["not_started", "done"].includes(t.status) && <StatusBadge status={t.status} reason={t.statusReason} />}
        {subs.length > 0 && <ExecBar exec={roll.get(t.id)} className="hidden sm:inline-flex" />}
        <ItemMoreMenu id={t.id} title={t.title} kind="task" first={n === 0} last={n === list.length - 1} />
          </>
        }
      >
        <SubtaskRows subs={subs} nameOf={nameOf} today={today} />
      </TreeRow>
    );
  };

  return (
    <div className="grid min-w-0 max-w-5xl grid-cols-1 gap-3">
      <PageToolbar
        title={
          <span className="flex items-center gap-1">
            <BackButton fallback="/strategy" />
            {plan.title}
          </span>
        }
      >
        <StatusMenu
          id={plan.id}
          status={plan.status}
          trigger={
            <Button size="sm" variant="outline">
              <StatusBadge status={plan.status} /> <ChevronDown />
            </Button>
          }
        />
        <ItemDialog
          kind="plan"
          item={plan}
          people={people}
          templates={tOptions}
          trigger={
            <Button size="sm" variant="outline">
              <Pencil /> Edit
            </Button>
          }
        />
        <ItemDialog
          kind="task"
          parentId={plan.id}
          defaultOwner={plan.ownerId}
          people={people}
          templates={tOptions}
          trigger={
            <Button size="sm">
              <Plus /> Add task
            </Button>
          }
        />
        <ItemMoreMenu id={plan.id} title={plan.title} kind="plan" afterRemove="/strategy" />
      </PageToolbar>

      <section className="grid gap-3 rounded-xl border bg-card p-4">
        <ExecBar exec={roll.get(plan.id)} wide />
        <Facts
          rows={[
            ["Responsible", nameOf(plan.ownerId)],
            ["Category", catLabel(plan.category)],
            ["Start", plan.startDate ? dayText(plan.startDate) : "-"],
            ["Target", plan.dueDate ? <Due key="d" day={plan.dueDate} overdue={isOverdue(plan, today)} /> : "-"],
            ["Priority", PRIORITY_LABEL[plan.priority]],
            ["Tasks", `${tasks.filter((t) => t.status === "done").length} of ${tasks.length} done`],
          ]}
        />
        {plan.description && <p className="text-sm text-muted-foreground">{plan.description}</p>}
        {plan.statusReason && <p className="text-sm">Status note: {plan.statusReason}</p>}
      </section>

      <Section title="Tasks" hint={tasks.length ? `${open.length} to do` : undefined}>
        {open.length ? <ul className="divide-y">{open.map((t, n) => row(t, n, open, true))}</ul> : <p className="text-sm text-muted-foreground">{tasks.length ? "Every task is finished." : "No tasks yet. Add the first one."}</p>}
        {closed.length > 0 && (
          <details>
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Finished ({closed.length})</summary>
            <ul className="divide-y">{closed.map((t, n) => row(t, n, closed, false))}</ul>
          </details>
        )}
      </Section>

      {plan.notes.trim() && (
        <Section title="Notes">
          <Notes text={plan.notes} />
        </Section>
      )}
      <FilesSection itemId={plan.id} files={files} evidence={false} />
      <Activity itemId={plan.id} events={events} />
    </div>
  );
}
