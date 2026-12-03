import { CLOSED, KIND_LABEL, NEEDS_REASON, parentKind, type Kind, type Status } from "./model";

/**
 * The rules of plan › task › subtask, kept pure so the server actions, the import and the tests apply exactly the same
 * ones. A parent is always exactly one level up, so the tree can never loop back on itself.
 */

/** Why `kind` cannot sit under this parent, or null when it can. */
export function parentProblem(kind: Kind, parent: { kind: string } | null): string | null {
  const want = parentKind(kind);
  if (want == null) return parent ? "A plan does not sit under anything." : null;
  if (!parent) return `A ${KIND_LABEL[kind].toLowerCase()} needs a ${KIND_LABEL[want].toLowerCase()} above it.`;
  if (parent.kind !== want) return `A ${KIND_LABEL[kind].toLowerCase()} goes under a ${KIND_LABEL[want].toLowerCase()}.`;
  return null;
}

/** Children that still have to finish before their parent can be marked done. */
export const openChildren = (children: readonly { status: Status }[]) => children.filter((c) => !CLOSED.includes(c.status) && c.status !== "draft");

/** Why the status change cannot happen, or null. */
export function statusProblem(to: Status, reason: string, children: readonly { status: Status }[]): string | null {
  if (to === "draft") return "Pick another status.";
  if (NEEDS_REASON.includes(to) && !reason.trim()) return "Say why, so the others know.";
  if (to === "done" || to === "review") {
    const open = openChildren(children).length;
    if (open) return `Finish the ${open} open item${open === 1 ? "" : "s"} under it first, or cancel what is no longer needed.`;
  }
  return null;
}

/**
 * Marking done: with a reviewer set (and someone else marking it), it waits for the reviewer instead. The reviewer's
 * own "done" confirms it.
 */
export function doneStatus(reviewerId: number | null, actorId: number): Status {
  return reviewerId != null && reviewerId !== actorId ? "review" : "done";
}

/**
 * What a task becomes after one of its subtasks changed: done (or waiting for review) once every subtask is closed and
 * at least one is done; back in progress when a subtask opens again under a finished task. Null = leave it.
 */
export function taskAfterSubtasks(task: { status: Status; reviewerId: number | null }, subtasks: readonly { status: Status }[], actorId: number): Status | null {
  const live = subtasks.filter((s) => s.status !== "draft");
  if (!live.length) return null;
  const allClosed = live.every((s) => CLOSED.includes(s.status));
  const anyDone = live.some((s) => s.status === "done");
  if (allClosed && anyDone && !["done", "review", "cancelled", "deferred"].includes(task.status)) return doneStatus(task.reviewerId, actorId);
  if (!allClosed && (task.status === "done" || task.status === "review")) return "in_progress";
  return null;
}
