import { describe, expect, it } from "vitest";
import { breakdown, byOwner, execution, leaves, onTime, rollup, type PItem } from "@/lib/strategy/progress";
import { doneStatus, parentProblem, statusProblem, taskAfterSubtasks } from "@/lib/strategy/rules";
import { monthsBetween, quarterOf, quarterRange, quartersBetween, weekOf } from "@/lib/strategy/model";

let n = 0;
const item = (p: Partial<PItem> & Pick<PItem, "kind">): PItem => ({ id: ++n, parentId: null, status: "not_started", weight: 1, ownerId: 1, dueDate: null, doneDay: null, ...p });

/** plan > 2 tasks (one with 2 subtasks) */
function tree() {
  const plan = item({ kind: "plan" });
  const t1 = item({ kind: "task", parentId: plan.id });
  const t2 = item({ kind: "task", parentId: plan.id });
  const s1 = item({ kind: "subtask", parentId: t2.id });
  const s2 = item({ kind: "subtask", parentId: t2.id, weight: 3 });
  return { plan, t1, t2, s1, s2, all: [plan, t1, t2, s1, s2] };
}

describe("strategy execution", () => {
  it("is N/A when there is nothing to count", () => {
    expect(execution([]).pct).toBeNull();
    expect(execution(leaves([item({ kind: "plan" })])).pct).toBeNull();
  });

  it("counts leaves only: a parent is never counted on top of its children", () => {
    const t = tree();
    expect(leaves(t.all).map((l) => l.id).sort()).toEqual([t.t1.id, t.s1.id, t.s2.id].sort());
    t.t1.status = "done";
    const e = execution(leaves(t.all));
    expect(e).toMatchObject({ count: 3, doneCount: 1, weight: 5, doneWeight: 1, pct: 20 });
  });

  it("counts a done leaf exactly once in every rollup above it", () => {
    const t = tree();
    t.s2.status = "done";
    const r = rollup(t.all);
    expect(r.get(t.t2.id)!.doneWeight).toBe(3);
    expect(r.get(t.plan.id)!).toMatchObject({ weight: 5, doneWeight: 3, pct: 60 });
    expect(r.get(t.s2.id)!.pct).toBe(100);
  });

  it("drops reopened work from done straight away", () => {
    const t = tree();
    t.t1.status = "done";
    expect(execution(leaves(t.all)).doneWeight).toBe(1);
    t.t1.status = "in_progress";
    expect(execution(leaves(t.all)).doneWeight).toBe(0);
  });

  it("takes cancelled, deferred and draft work out of the count, with everything under it", () => {
    const t = tree();
    t.s1.status = "cancelled";
    expect(execution(leaves(t.all)).weight).toBe(4);
    t.t2.status = "deferred"; // its subtasks go with it
    expect(leaves(t.all).map((l) => l.id)).toEqual([t.t1.id]);
    t.t1.status = "cancelled";
    // a plan is never work: with nothing left, nothing is counted
    expect(leaves(t.all)).toEqual([]);
  });

  it("a parent whose children are all cancelled becomes a leaf again", () => {
    const t = tree();
    t.s1.status = "cancelled";
    t.s2.status = "cancelled";
    expect(leaves(t.all).map((l) => l.id).sort()).toEqual([t.t1.id, t.t2.id].sort());
  });

  it("keeps blocked and overdue work in the count, in groups that never overlap", () => {
    const t = tree();
    t.t1.status = "blocked";
    t.t1.dueDate = "2027-01-01";
    t.s1.dueDate = "2027-01-01";
    t.s2.status = "done";
    const ls = leaves(t.all);
    expect(execution(ls).weight).toBe(5);
    const b = breakdown(ls, "2027-02-01");
    expect(b).toEqual({ done: 1, blocked: 1, overdue: 1, open: 0, noDate: 0 });
    expect(b.done + b.blocked + b.overdue + b.open).toBe(ls.length);
  });

  it("counts each leaf for its current owner only, and shows vacant work apart", () => {
    const t = tree();
    t.t1.ownerId = 7;
    t.s1.ownerId = null;
    t.s2.ownerId = 7;
    t.s2.status = "done";
    const rows = byOwner(leaves(t.all), { from: "2027-01-01", to: "2027-12-31" }, "2027-06-01");
    const seven = rows.find((r) => r.ownerId === 7)!;
    expect(seven.exec).toMatchObject({ count: 2, weight: 4, doneWeight: 3 });
    expect(rows.find((r) => r.ownerId === null)!.exec.count).toBe(1);
    // reassigning moves the leaf, never copies it
    t.s2.ownerId = 9;
    const again = byOwner(leaves(t.all), { from: "2027-01-01", to: "2027-12-31" }, "2027-06-01");
    expect(again.reduce((s, r) => s + r.exec.count, 0)).toBe(3);
    expect(again.find((r) => r.ownerId === 9)!.exec.doneWeight).toBe(3);
  });

  it("on-time rate: done by the due date, out of all due in the period; provisional until the period ends", () => {
    const a = item({ kind: "task", dueDate: "2027-03-10", status: "done", doneDay: "2027-03-09" });
    const b = item({ kind: "task", dueDate: "2027-03-20", status: "done", doneDay: "2027-03-25" });
    const c = item({ kind: "task", dueDate: "2027-03-25" });
    const d = item({ kind: "task", dueDate: "2027-05-01" });
    const r = onTime([a, b, c, d], "2027-03-01", "2027-03-31", "2027-04-02");
    expect(r).toMatchObject({ due: 3, onTime: 1, provisional: false });
    expect(r.pct).toBeCloseTo(33.3, 1);
    expect(onTime([d], "2027-03-01", "2027-03-31", "2027-04-02").pct).toBeNull();
    expect(onTime([a], "2027-03-01", "2027-03-31", "2027-03-15").provisional).toBe(true);
  });
});

describe("strategy tree rules", () => {
  it("allows only the level right above: plan › task › subtask", () => {
    expect(parentProblem("plan", null)).toBeNull();
    expect(parentProblem("task", { kind: "plan" })).toBeNull();
    expect(parentProblem("subtask", { kind: "task" })).toBeNull();
    expect(parentProblem("subtask", { kind: "plan" })).toMatch(/goes under a task/);
    expect(parentProblem("task", null)).toMatch(/needs a plan/);
    expect(parentProblem("plan", { kind: "plan" })).toMatch(/does not sit under/);
    expect(parentProblem("task", { kind: "initiative" })).toMatch(/goes under a plan/);
  });

  it("will not mark a parent done while a child is open, and asks why for blocked, cancelled and on hold", () => {
    expect(statusProblem("done", "", [{ status: "in_progress" }, { status: "done" }])).toMatch(/Finish the 1 open item/);
    expect(statusProblem("review", "", [{ status: "not_started" }])).toMatch(/Finish the 1 open item/);
    expect(statusProblem("done", "", [{ status: "cancelled" }, { status: "done" }])).toBeNull();
    expect(statusProblem("blocked", " ", [])).toMatch(/Say why/);
    expect(statusProblem("deferred", "", [])).toMatch(/Say why/);
    expect(statusProblem("cancelled", "no longer needed", [])).toBeNull();
    expect(statusProblem("draft", "", [])).toMatch(/another status/);
  });

  it("sends done work to its reviewer, unless the reviewer marks it", () => {
    expect(doneStatus(null, 1)).toBe("done");
    expect(doneStatus(2, 1)).toBe("review");
    expect(doneStatus(2, 2)).toBe("done");
  });

  it("a task follows its subtasks: done when all are finished, back in progress when one opens", () => {
    const task = { status: "in_progress" as const, reviewerId: null };
    expect(taskAfterSubtasks(task, [{ status: "done" }, { status: "cancelled" }], 1)).toBe("done");
    expect(taskAfterSubtasks(task, [{ status: "done" }, { status: "in_progress" }], 1)).toBeNull();
    // all cancelled is not "done"
    expect(taskAfterSubtasks(task, [{ status: "cancelled" }], 1)).toBeNull();
    expect(taskAfterSubtasks({ status: "not_started", reviewerId: 5 }, [{ status: "done" }], 1)).toBe("review");
    expect(taskAfterSubtasks({ status: "done", reviewerId: null }, [{ status: "done" }, { status: "not_started" }], 1)).toBe("in_progress");
    expect(taskAfterSubtasks({ status: "done", reviewerId: null }, [{ status: "done" }], 1)).toBeNull();
    expect(taskAfterSubtasks({ status: "blocked", reviewerId: null }, [], 1)).toBeNull();
  });
});

describe("strategy calendar helpers", () => {
  it("quarters, weeks and months", () => {
    expect(quarterOf("2027-05-31")).toBe("2027-Q2");
    expect(quarterRange("2027-Q1")).toEqual({ from: "2027-01-01", to: "2027-03-31" });
    expect(quartersBetween("2027-01-01", "2027-12-31")).toEqual(["2027-Q1", "2027-Q2", "2027-Q3", "2027-Q4"]);
    expect(weekOf("2026-12-03")).toBe("2026-11-30"); // a Thursday → its Monday
    expect(weekOf("2026-11-30")).toBe("2026-11-30");
    expect(monthsBetween("2027-01-15", "2027-03-02")).toEqual(["2027-01-01", "2027-02-01", "2027-03-01"]);
  });
});
