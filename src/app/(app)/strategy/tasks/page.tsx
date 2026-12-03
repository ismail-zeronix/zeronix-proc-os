import Link from "next/link";
import { PageToolbar } from "@/components/page-toolbar";
import { Pager, pageParam } from "@/components/pager";
import { dubaiToday } from "@/lib/dates";
import { currentOrgId } from "@/lib/org";
import { requireStrategy } from "@/lib/strategy/access";
import { planOf } from "@/lib/strategy/dashboard";
import { allItems, founders, listTemplates, peopleById, type ItemRow } from "@/lib/strategy/data";
import { CLOSED, PRIORITIES, PRIORITY_LABEL } from "@/lib/strategy/model";
import { isOverdue } from "@/lib/strategy/progress";
import { DoneBox } from "../item-forms";
import { Due, PriorityTag, StatusBadge } from "../strategy-ui";
import { SubtaskRows } from "../task-tree";
import { TreeRow } from "../tree-row";
import { TaskFilters, type FilterDef } from "./filters";

export const metadata = { title: "My tasks · Zeronix Strategy" };

/** Tasks per page: short enough to scan. */
const PER_PAGE = 25;

const addDays = (day: string, n: number) => new Date(Date.parse(day + "T00:00:00Z") + n * 86400_000).toISOString().slice(0, 10);

/**
 * My tasks, and every founder's: tasks and subtasks with filters for person, category, status, priority and
 * deadline. A subtask shows when its own person is the one asked for and the task is someone else's.
 */
export default async function TasksPage({ searchParams }: PageProps<"/strategy/tasks">) {
  const access = await requireStrategy();
  const me = access.user.id;
  const sp = await searchParams;
  const get = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const who = get("who") || "me";
  const status = get("status") || "open";
  const category = get("category");
  const priority = get("priority");
  const due = get("due");
  const q = get("q").toLowerCase();
  const orgId = await currentOrgId();
  const today = dubaiToday();
  const [items, people, templates] = await Promise.all([allItems(orgId), founders(orgId), listTemplates(orgId)]);
  const plan = planOf(items);
  const byId = new Map(items.map((i) => [i.id, i]));
  const person = who === "me" ? me : who === "all" ? null : Number(who) || null;
  const noOwner = get("owner") === "none";

  const responsible = (i: ItemRow) => [i.ownerId, ...i.coOwners];
  const rows = items.filter((i) => {
    if (i.kind === "plan") return false;
    const parentPlan = plan.get(i.id);
    if (!parentPlan || ["cancelled", "deferred"].includes(parentPlan.status)) return false;
    if (person != null) {
      if (i.kind === "task" && !responsible(i).includes(person)) return false;
      // a subtask counts on its own only when it is this person's and the task is not
      if (i.kind === "subtask") {
        const task = byId.get(i.parentId!);
        if (i.ownOwnerId !== person || (task && responsible(task).includes(person))) return false;
      }
    } else if (i.kind === "subtask") return false;
    if (noOwner && i.ownerId != null) return false;
    if (status === "open" && CLOSED.includes(i.status)) return false;
    if (status !== "open" && status !== "all" && i.status !== status) return false;
    const cat = i.kind === "task" ? i.category : (byId.get(i.parentId!)?.category ?? "");
    if (category && cat !== category) return false;
    if (priority && i.priority !== priority) return false;
    if (due === "overdue" && !isOverdue(i, today)) return false;
    if (due === "week" && !(i.dueDate && i.dueDate >= today && i.dueDate <= addDays(today, 7))) return false;
    if (due === "month" && !(i.dueDate && i.dueDate >= today && i.dueDate <= addDays(today, 31))) return false;
    if (due === "none" && i.dueDate) return false;
    if (q && !`${i.title} ${i.notes}`.toLowerCase().includes(q)) return false;
    return true;
  });
  rows.sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.id - b.id);
  const page = Math.min(pageParam(sp.page), Math.max(1, Math.ceil(rows.length / PER_PAGE)));
  const shown = rows.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const subsOf = new Map<number, ItemRow[]>();
  for (const i of items) if (i.kind === "subtask" && i.parentId != null) subsOf.set(i.parentId, [...(subsOf.get(i.parentId) ?? []), i]);
  const names = await peopleById([...shown.flatMap(responsible), ...shown.flatMap((i) => (subsOf.get(i.id) ?? []).map((s) => s.ownOwnerId))].filter((x): x is number => x != null));
  const nameOf = (uid: number | null) => (uid == null ? "Nobody yet" : (names.get(uid) ?? "Former user"));

  const defs: FilterDef[] = [
    { key: "who", label: "Person", fallback: "me", options: [{ value: "me", label: "My tasks" }, { value: "all", label: "Everyone" }, ...people.filter((p) => p.id !== me).map((p) => ({ value: String(p.id), label: p.name }))] },
    { key: "status", label: "Status", fallback: "open", options: [{ value: "open", label: "To do" }, { value: "not_started", label: "Not started" }, { value: "in_progress", label: "In progress" }, { value: "blocked", label: "Blocked" }, { value: "review", label: "Waiting for review" }, { value: "done", label: "Done" }, { value: "all", label: "Any status" }] },
    { key: "due", label: "Deadline", fallback: "", options: [{ value: "", label: "Any deadline" }, { value: "overdue", label: "Overdue" }, { value: "week", label: "Next 7 days" }, { value: "month", label: "Next 31 days" }, { value: "none", label: "No deadline" }] },
    { key: "category", label: "Category", fallback: "", options: [{ value: "", label: "Any category" }, ...templates.map((t) => ({ value: t.key, label: t.label }))] },
    { key: "priority", label: "Priority", fallback: "", options: [{ value: "", label: "Any priority" }, ...PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))] },
  ];

  const title = person === me ? "My tasks" : person != null ? `${people.find((p) => p.id === person)?.name ?? "Their"}'s tasks` : noOwner ? "Tasks with nobody responsible" : "All tasks";
  return (
    <div className="grid min-w-0 max-w-5xl grid-cols-1 gap-3">
      <PageToolbar title={title} meta={rows.length === 1 ? "1 task" : `${rows.length} tasks`} />
      <TaskFilters defs={defs} />
      {rows.length ? (
        <ul className="divide-y rounded-xl border bg-card px-3">
          {shown.map((i) => {
            const task = i.kind === "subtask" ? byId.get(i.parentId!) : i;
            const subs = i.kind === "task" ? (subsOf.get(i.id) ?? []) : [];
            return (
              <TreeRow
                key={i.id}
                label={i.title}
                count={subs.length}
                defaultOpen={false}
                head={
                  <>
                    <DoneBox id={i.id} status={i.status} label={i.title} reviewer={i.reviewerId != null} />
                    <Link href={`/strategy/tasks/${task!.id}`} className="grid min-w-0 flex-1 gap-0.5">
                      <span className={`truncate text-sm font-medium hover:underline ${i.status === "done" ? "text-muted-foreground line-through" : ""}`}>{i.title}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {plan.get(i.id)?.title}
                        {i.kind === "subtask" ? ` › ${task?.title}` : ""}
                        {person == null || i.coOwners.length ? ` · ${responsible(i).map(nameOf).join(", ")}` : ""}
                        {subs.length ? ` · ${subs.filter((s) => s.status === "done").length}/${subs.length} subtasks` : ""}
                      </span>
                    </Link>
                    <PriorityTag priority={i.priority} />
                    {!["not_started", "done"].includes(i.status) && <StatusBadge status={i.status} reason={i.statusReason} />}
                    <Due day={i.dueDate} overdue={isOverdue(i, today)} />
                  </>
                }
              >
                <SubtaskRows subs={subs} nameOf={nameOf} today={today} />
              </TreeRow>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">{person === me && status === "open" ? "Nothing to do. Every task of yours is finished." : "No tasks match these filters."}</p>
      )}
      <Pager path="/strategy/tasks" params={sp} page={page} total={rows.length} pageSize={PER_PAGE} />
    </div>
  );
}
