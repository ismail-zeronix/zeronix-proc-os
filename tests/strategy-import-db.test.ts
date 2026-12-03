import "dotenv/config";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

const live = !!process.env.DATABASE_URL;
const tag = `STRT${Date.now()}`;

/** A small plan file in the shape of Zeronix_Vision_2027_Internal_Seed.json (schema 1.0). */
const seed = (over: Record<string, unknown> = {}) => ({
  schema_version: "1.0",
  plan_key: `${tag}-PLAN`,
  name: "Test plan 2027",
  start_period: "2026-12",
  end_period: "2027-12",
  roles: [
    { key: "STR", label: "Strategy founder" },
    { key: "S1", label: "Salesperson" },
  ],
  templates: [
    { key: "01", name: "Weakness", fields: [{ label: "Area", type: "text" }] },
    { key: "02", name: "Notes", fields: [] },
  ],
  pillars: [{ id: "P01", name: "Sales" }],
  objectives: [{ id: "O01", pillar_id: "P01", title: "Grow sales", success_criteria: "AED 1m" }],
  initiatives: [
    {
      id: "I01",
      pillar_id: "P01",
      objective_id: "O01",
      title: "Hire a salesperson",
      proposed_owner_role: "STR",
      planned_period: "2027-01",
      weight: 1,
      tasks: [
        { id: "T01", title: "Write the job post", proposed_owner_role: "STR", weight: 1, subtasks: [{ id: "S01", title: "Draft", proposed_owner_role: "S1", weight: 1, evidence_required: true }] },
        { id: "T02", title: "Interview", proposed_owner_role: "STR", weight: 2, subtasks: [] },
      ],
    },
  ],
  metrics: [{ name: "Net sales", definition: "Monthly", source: "Accounts", proposed_owner_role: "STR", cadence: "monthly" }],
  observations: [{ title: "Follow-up is slow", type: "Weakness", description: "Seen in November", visibility: "leadership", provenance: "founder call" }],
  ...over,
});

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!live)("strategy plan import (throwaway organisation)", () => {
  let db: any, schema: any, D: any, O: any, X: any, data: any;
  let orgId = 0;
  let founder = 0;
  let other = 0;
  const opts = (roles: Record<string, number | null> = {}) => ({ roles, monthEndDue: false });
  const run = (s: any, o = opts()) => O.withOrg(orgId, (tx: any) => X.importSeed(tx, orgId, founder, X.parseSeed(JSON.stringify(s)), o, JSON.stringify(s), new Set([founder, other])));
  const itemCount = async () => (await db.execute(D.sql`SELECT count(*)::int n FROM strategy_items WHERE organization_id = ${orgId} AND archived_at IS NULL`)).rows[0].n;
  const item = async (ext: string) => (await db.select().from(schema.strategyItems).where(D.and(D.eq(schema.strategyItems.organizationId, orgId), D.eq(schema.strategyItems.externalId, ext))))[0];

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    O = await import("@/lib/org");
    X = await import("@/lib/strategy/import");
    data = await import("@/lib/strategy/data");
    orgId = (await db.insert(schema.organizations).values({ name: tag }).returning({ id: schema.organizations.id }))[0].id;
    const user = (n: string) => ({ name: `${tag}-${n}`, email: `${tag}-${n}@example.test`, passwordHash: "x", role: "admin", organizationId: orgId });
    founder = (await db.insert(schema.users).values(user("a")).returning({ id: schema.users.id }))[0].id;
    other = (await db.insert(schema.users).values(user("b")).returning({ id: schema.users.id }))[0].id;
  });

  it("a check that is rolled back writes nothing", async () => {
    class Rollback extends Error {}
    let report: any;
    await expect(
      O.withOrg(orgId, async (tx: any) => {
        report = await X.importSeed(tx, orgId, founder, X.parseSeed(JSON.stringify(seed())), opts(), "", new Set([founder]));
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
    // 1 plan, 2 tasks (the initiative and the observation), 2 subtasks
    expect(report.items.added).toBe(5);
    expect(report.counts).toEqual({ plans: 1, tasks: 2, subtasks: 2, kpis: 1 });
    expect(await itemCount()).toBe(0);
    expect((await db.execute(D.sql`SELECT count(*)::int n FROM strategy_plans WHERE organization_id = ${orgId}`)).rows[0].n).toBe(0);
  });

  it("brings five levels in as plan › task › subtask, with the smallest steps kept in the notes", async () => {
    const r = await run(seed(), opts({ STR: founder, S1: null }));
    expect(r.items).toMatchObject({ added: 5, updated: 0, unchanged: 0, archived: 0 });
    expect(r.kpis.added).toBe(1);
    const plan = await item("plan-sales");
    expect(plan).toMatchObject({ kind: "plan", title: "Sales & Purchase", status: "not_started", category: "sales", startDate: "2026-12-01", dueDate: "2027-12-31", parentId: null });
    expect(plan.notes).toContain("Grow sales: AED 1m");
    const task = await item("I01");
    expect(task).toMatchObject({ kind: "task", parentId: plan.id, ownerId: founder, ownerRoleKey: "STR", startDate: "2027-01-01", dueDate: null, category: "sales" });
    // a subtask of the task owner's role follows the task (no owner of its own)
    expect(await item("T01")).toMatchObject({ kind: "subtask", parentId: task.id, ownerId: null, notes: "- Draft" });
    expect(await item("obs-follow-up-is-slow")).toMatchObject({ kind: "task", parentId: plan.id, category: "weakness", description: "Seen in November" });
    expect(await item("O01")).toBeUndefined();
    expect(await item("S01")).toBeUndefined();
  });

  it("a second import of the same file changes nothing and adds no duplicates", async () => {
    const r = await run(seed(), opts({ STR: founder, S1: null }));
    expect(r.items).toMatchObject({ added: 0, updated: 0, unchanged: 5, archived: 0, kept: [] });
    expect(r.kpis).toEqual({ added: 0, updated: 0 });
    expect(await itemCount()).toBe(5);
  });

  it("keeps items changed in the app and updates the untouched ones", async () => {
    await db.update(schema.strategyItems).set({ title: "Changed in the app", editedAt: new Date() }).where(D.eq(schema.strategyItems.id, (await item("T01")).id));
    const s = seed();
    s.initiatives[0].tasks[0].title = "New title from the file";
    s.initiatives[0].tasks[1].title = "Interview three people";
    const r = await run(s, opts({ STR: founder, S1: null }));
    expect(r.items.kept).toEqual([{ externalId: "T01", title: "Changed in the app" }]);
    expect(r.items.updated).toBe(1);
    expect((await item("T01")).title).toBe("Changed in the app");
    expect((await item("T02")).title).toBe("Interview three people");
  });

  it("archives untouched rows of the old layout, and brings one back when the file has it again", async () => {
    const plan = await item("plan-sales");
    await db.insert(schema.strategyItems).values({ organizationId: orgId, planId: plan.planId, kind: "plan", externalId: "P01", title: "Sales (old pillar)" });
    const r = await run(seed(), opts({ STR: founder, S1: null }));
    expect(r.items.archived).toBe(1);
    expect((await item("P01")).archivedAt).not.toBeNull();
    expect((await item("plan-sales")).archivedAt).toBeNull();
    await db.update(schema.strategyItems).set({ archivedAt: new Date() }).where(D.eq(schema.strategyItems.id, (await item("T02")).id));
    const again = await run(seed(), opts({ STR: founder, S1: null }));
    expect(again.items.added).toBe(0);
    expect((await item("T02")).archivedAt).toBeNull();
  });

  it("gives tasks the last day of their planned month as the deadline when asked", () => {
    const rows = X.seedRows(X.parseSeed(JSON.stringify(seed())), { monthEndDue: true });
    expect(rows.find((r: any) => r.ext === "I01").due).toBe("2027-01-31");
    expect(X.seedRows(X.parseSeed(JSON.stringify(seed())), { monthEndDue: false }).find((r: any) => r.ext === "I01").due).toBeNull();
  });

  it("refuses a file with a reference to nothing, and writes nothing", async () => {
    const s = seed({ plan_key: `${tag}-BAD` });
    s.initiatives[0].objective_id = "O99";
    const before = await itemCount();
    await expect(run(s)).rejects.toThrow(/O99/);
    expect(await itemCount()).toBe(before);
  });

  it("refuses to give a role to someone who is not a founder", async () => {
    await expect(O.withOrg(orgId, (tx: any) => X.importSeed(tx, orgId, founder, X.parseSeed(JSON.stringify(seed())), opts({ STR: other }), "", new Set([founder])))).rejects.toThrow(/founder/);
  });

  it("lists only live plans, tasks and subtasks; a subtask with no owner of its own shows its task's", async () => {
    const items = await data.allItems(orgId);
    expect(items.some((i: any) => i.title === "Sales (old pillar)")).toBe(false);
    const task = items.find((i: any) => i.title === "Hire a salesperson");
    const sub = items.find((i: any) => i.title === "Interview");
    expect(sub).toMatchObject({ kind: "subtask", ownOwnerId: null, ownerId: task.ownerId });
  });
});
