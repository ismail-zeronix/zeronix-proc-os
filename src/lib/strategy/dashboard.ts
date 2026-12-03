import "server-only";
import { allItems, currentContainer, peopleById, type ItemRow } from "./data";
import { CLOSED, monthsBetween } from "./model";
import { breakdown, byOwner, execution, inScope, isOverdue, leaves, rollup, type Breakdown, type Execution, type OwnerFigures } from "./progress";

/**
 * Everything the Strategy dashboard shows, worked out from the live items (rules in progress.ts):
 * - progress = done tasks and subtasks (the smallest pieces of work) out of all of them, never typed in by hand;
 * - the task counts (completed, pending, overdue, blocked) count tasks only, the way the founders talk about them.
 */

export interface PlanCard {
  item: ItemRow;
  exec: Execution;
  tasks: number;
  tasksDone: number;
  overdue: number;
  blocked: number;
  ownerName: string;
}

export interface Dashboard {
  today: string;
  plans: PlanCard[];
  /** Plans not finished, cancelled or on hold. */
  activePlans: number;
  exec: Execution;
  parts: Breakdown;
  tasks: { done: number; pending: number; overdue: number; blocked: number; review: number };
  /** The next deadlines of open tasks and subtasks, overdue ones first (at most 8). */
  upcoming: { item: ItemRow; planTitle: string; ownerName: string }[];
  founders: (OwnerFigures & { name: string })[];
  /** Tasks and subtasks finished per month. */
  monthly: { month: string; done: number }[];
}


/** The plan each item belongs to. */
export function planOf(items: readonly ItemRow[]): Map<number, ItemRow> {
  const byId = new Map(items.map((i) => [i.id, i]));
  const out = new Map<number, ItemRow>();
  for (const i of items) {
    let cur: ItemRow | undefined = i;
    for (let n = 0; cur && cur.kind !== "plan" && n < 4; n++) cur = cur.parentId == null ? undefined : byId.get(cur.parentId);
    if (cur?.kind === "plan") out.set(i.id, cur);
  }
  return out;
}

export async function dashboard(orgId: number, today: string): Promise<Dashboard> {
  const [items, container] = await Promise.all([allItems(orgId), currentContainer(orgId)]);
  const live = inScope(items) as ItemRow[];
  const liveIds = new Set(live.map((i) => i.id));
  const ls = leaves(items) as ItemRow[];
  const roll = rollup(items);
  const plans = items.filter((i) => i.kind === "plan");
  const plan = planOf(items);

  const tasks = live.filter((i) => i.kind === "task");
  const names = await peopleById(items.flatMap((i) => (i.ownerId != null ? [i.ownerId] : [])));
  const nameOf = (id: number | null) => (id == null ? "No owner" : (names.get(id) ?? "Former user"));

  const cards: PlanCard[] = plans.map((p) => {
    const mine = tasks.filter((t) => t.parentId === p.id);
    const myLeaves = ls.filter((l) => plan.get(l.id)?.id === p.id);
    return {
      item: p,
      exec: roll.get(p.id)!,
      tasks: mine.length,
      tasksDone: mine.filter((t) => t.status === "done").length,
      overdue: myLeaves.filter((l) => isOverdue(l, today)).length,
      blocked: myLeaves.filter((l) => l.status === "blocked").length,
      ownerName: nameOf(p.ownerId),
    };
  });

  const upcoming = live
    .filter((i) => i.kind !== "plan" && !CLOSED.includes(i.status) && i.dueDate)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))
    .slice(0, 8)
    .map((item) => ({ item, planTitle: plan.get(item.id)?.title ?? "", ownerName: nameOf(item.ownerId) }));

  // months from the start of the plan year (at most 12) up to this one
  const first = container?.startOn && container.startOn <= today ? container.startOn : today;
  const months = monthsBetween(first, today).slice(-12);
  const doneIn = new Map<string, number>();
  for (const i of items) if (i.kind !== "plan" && i.status === "done" && i.doneDay && liveIds.has(i.id)) doneIn.set(i.doneDay.slice(0, 7), (doneIn.get(i.doneDay.slice(0, 7)) ?? 0) + 1);

  const period = { from: container?.startOn ?? today, to: container?.endOn ?? today };
  return {
    today,
    plans: cards,
    activePlans: plans.filter((p) => !CLOSED.includes(p.status)).length,
    exec: execution(ls),
    parts: breakdown(ls, today),
    tasks: {
      done: tasks.filter((t) => t.status === "done").length,
      pending: tasks.filter((t) => t.status !== "done").length,
      overdue: tasks.filter((t) => isOverdue(t, today)).length,
      blocked: tasks.filter((t) => t.status === "blocked").length,
      review: live.filter((t) => t.status === "review").length,
    },
    upcoming,
    founders: byOwner(ls, period, today)
      .map((o) => ({ ...o, name: nameOf(o.ownerId) }))
      .sort((a, b) => (a.ownerId == null ? 1 : b.ownerId == null ? -1 : a.name.localeCompare(b.name))),
    monthly: months.map((m) => ({ month: m.slice(0, 7), done: doneIn.get(m.slice(0, 7)) ?? 0 })),
  };
}
