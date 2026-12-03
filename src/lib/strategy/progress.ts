import { isWork, OUT_OF_SCOPE, type Kind, type Status } from "./model";

/**
 * How execution is counted (STRATEGY.md). Pure functions over the plan's items, so every number on the Strategy pages
 * comes from one place and the tests pin the rules down:
 * - A leaf is a task or subtask with no live children. Only leaves count, so a parent is never counted on
 *   top of its children.
 * - Cancelled and on-hold items are out of the count, and so is everything under them.
 * - Execution = done leaf weight / all leaf weight. No leaves = null (shown as N/A, never 0% or 100%).
 * - Blocked and overdue work stays in the count: it is late, not gone.
 * - A founder's figures count only the leaves they own now; contributors are not counted.
 * Logins, clicks and time spent in the app are never measured.
 */

export interface PItem {
  id: number;
  parentId: number | null;
  kind: Kind;
  status: Status;
  weight: number;
  ownerId: number | null;
  dueDate: string | null;
  /** UAE day it was marked done (null unless done). */
  doneDay: string | null;
}

export interface Execution {
  /** Leaves counted, and those done. */
  count: number;
  doneCount: number;
  weight: number;
  doneWeight: number;
  /** 0-100, or null when nothing is counted. */
  pct: number | null;
}

const outOfScope = (s: Status) => OUT_OF_SCOPE.includes(s);

/** Items still in the count: in scope themselves and with every ancestor in scope. */
export function inScope(items: readonly PItem[]): PItem[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const memo = new Map<number, boolean>();
  const ok = (i: PItem): boolean => {
    const known = memo.get(i.id);
    if (known !== undefined) return known;
    memo.set(i.id, false); // a loop (impossible by the level rule) counts as out
    const parent = i.parentId == null ? null : byId.get(i.parentId);
    const v = !outOfScope(i.status) && (parent == null ? true : ok(parent));
    memo.set(i.id, v);
    return v;
  };
  return items.filter(ok);
}

/** The leaves of a set of items: work in scope with no child in scope. */
export function leaves(items: readonly PItem[]): PItem[] {
  const live = inScope(items);
  const parents = new Set(live.map((i) => i.parentId).filter((p): p is number => p != null));
  return live.filter((i) => isWork(i.kind) && !parents.has(i.id));
}

export function execution(ls: readonly PItem[]): Execution {
  let weight = 0;
  let doneWeight = 0;
  let doneCount = 0;
  for (const l of ls) {
    weight += l.weight;
    if (l.status === "done") {
      doneWeight += l.weight;
      doneCount++;
    }
  }
  return { count: ls.length, doneCount, weight, doneWeight, pct: weight ? Math.round((doneWeight / weight) * 1000) / 10 : null };
}

/** The ids under an item (not the item itself). */
export function descendants(items: readonly PItem[], rootId: number): Set<number> {
  const kids = new Map<number, number[]>();
  for (const i of items) if (i.parentId != null) kids.set(i.parentId, [...(kids.get(i.parentId) ?? []), i.id]);
  const out = new Set<number>();
  const stack = [...(kids.get(rootId) ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    stack.push(...(kids.get(id) ?? []));
  }
  return out;
}

/** Execution of every item in the tree: a leaf is its own figure, a parent the figure of the leaves under it. */
export function rollup(items: readonly PItem[]): Map<number, Execution> {
  const ls = leaves(items);
  const leafIds = new Set(ls.map((l) => l.id));
  const byId = new Map(items.map((i) => [i.id, i]));
  const sums = new Map<number, PItem[]>();
  for (const l of ls) {
    // a leaf counts for itself and every ancestor
    let cur: PItem | undefined = l;
    const seen = new Set<number>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      sums.set(cur.id, [...(sums.get(cur.id) ?? []), l]);
      cur = cur.parentId == null ? undefined : byId.get(cur.parentId);
    }
  }
  const out = new Map<number, Execution>();
  for (const i of items) out.set(i.id, execution(sums.get(i.id) ?? (leafIds.has(i.id) ? [i] : [])));
  return out;
}

export interface Breakdown {
  done: number;
  blocked: number;
  /** Open, not blocked, past its due date. */
  overdue: number;
  /** Open, not blocked, not past due (or no date). */
  open: number;
  /** Open leaves with no due date (a part of `open`). */
  noDate: number;
}

/** Leaves split into groups that never overlap: done, blocked, overdue, open. */
export function breakdown(ls: readonly PItem[], today: string): Breakdown {
  const b: Breakdown = { done: 0, blocked: 0, overdue: 0, open: 0, noDate: 0 };
  for (const l of ls) {
    if (l.status === "done") b.done++;
    else if (l.status === "blocked") b.blocked++;
    else if (l.dueDate && l.dueDate < today) b.overdue++;
    else {
      b.open++;
      if (!l.dueDate) b.noDate++;
    }
  }
  return b;
}

export const isOverdue = (i: Pick<PItem, "status" | "dueDate">, today: string) => i.status !== "done" && !outOfScope(i.status) && !!i.dueDate && i.dueDate < today;

export interface OnTime {
  /** Leaves due in the period. */
  due: number;
  /** Of those, done on or before their due date. */
  onTime: number;
  pct: number | null;
  /** The period has not ended: late work may still be finished, so the rate can still change. */
  provisional: boolean;
}

/** Leaves due between `from` and `to` that were done by their due date, out of all leaves due then. */
export function onTime(ls: readonly PItem[], from: string, to: string, today: string): OnTime {
  const due = ls.filter((l) => l.dueDate && l.dueDate >= from && l.dueDate <= to);
  const ok = due.filter((l) => l.status === "done" && l.doneDay && l.doneDay <= l.dueDate!).length;
  return { due: due.length, onTime: ok, pct: due.length ? Math.round((ok / due.length) * 1000) / 10 : null, provisional: to >= today };
}

export interface OwnerFigures {
  ownerId: number | null;
  exec: Execution;
  parts: Breakdown;
  onTime: OnTime;
}

/** Figures per owner (null = vacant work): each leaf counts for its current owner only, so nothing is counted twice. */
export function byOwner(ls: readonly PItem[], period: { from: string; to: string }, today: string): OwnerFigures[] {
  const groups = new Map<number | null, PItem[]>();
  for (const l of ls) groups.set(l.ownerId, [...(groups.get(l.ownerId) ?? []), l]);
  return [...groups.entries()].map(([ownerId, g]) => ({ ownerId, exec: execution(g), parts: breakdown(g, today), onTime: onTime(g, period.from, period.to, today) }));
}

/** "42%" or "N/A". */
export const pctText = (p: number | null) => (p == null ? "N/A" : `${Number.isInteger(p) ? p : p.toFixed(1)}%`);
