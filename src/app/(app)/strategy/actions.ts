"use server";

import { and, asc, eq, isNull, max, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { removeStoredFile } from "@/lib/files-store";
import { currentOrgId, setTxOrg } from "@/lib/org";
import { setSetting } from "@/lib/settings";
import { assertStrategy } from "@/lib/strategy/access";
import { founders, listTemplates } from "@/lib/strategy/data";
import { importSeed, parseSeed, type ImportReport } from "@/lib/strategy/import";
import { childKind, KIND_LABEL, KINDS, NEEDS_REASON, PRIORITIES, STATUS_LABEL, STATUSES, type Kind, type Status } from "@/lib/strategy/model";
import { doneStatus, parentProblem, statusProblem, taskAfterSubtasks } from "@/lib/strategy/rules";
import type { Tx } from "@/lib/tx";
import { parseInput, UserError } from "@/lib/user-error";

/**
 * Every change in the Strategy app. Each action checks first that the caller is a founder of Zeronix's own install
 * (assertStrategy), works inside one transaction, and writes what changed to strategy_events with who and when.
 */

const I = schema.strategyItems;
const P = schema.strategyPlans;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid date");
const optDay = z
  .string()
  .trim()
  .transform((s) => s || null)
  .pipe(day.nullable());
const text = (maxLen: number) => z.string().trim().max(maxLen, `Keep it under ${maxLen} characters`);
const title = z.string().trim().min(1, "Give it a name").max(300, "Keep the name under 300 characters");
const id = z.number().int().positive();

function refresh() {
  revalidatePath("/strategy", "layout");
}

async function inOrgTx<T>(fn: (tx: Tx, orgId: number) => Promise<T>): Promise<T> {
  const orgId = await currentOrgId();
  return db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    return fn(tx, orgId);
  });
}

async function logEvent(
  tx: Tx,
  e: { orgId: number; userId: number; kind: (typeof schema.strategyEvents.$inferInsert)["kind"]; planId?: number | null; itemId?: number | null; body?: string; before?: unknown; after?: unknown },
) {
  await tx.insert(schema.strategyEvents).values({
    organizationId: e.orgId,
    userId: e.userId,
    kind: e.kind,
    planId: e.planId ?? null,
    itemId: e.itemId ?? null,
    body: e.body ?? "",
    before: e.before ?? null,
    after: e.after ?? null,
  });
}

/** Owners, contributors and reviewers must be founders (active admins and Founder users). */
async function checkPeople(orgId: number, ids: (number | null | undefined)[]) {
  const ok = new Set((await founders(orgId)).map((f) => f.id));
  for (const p of ids) if (p != null && !ok.has(p)) throw new UserError("Strategy work can only go to a founder.");
}

async function planFor(tx: Tx, orgId: number, planId: number) {
  const [p] = await tx.select().from(P).where(and(eq(P.organizationId, orgId), eq(P.id, planId))).for("update");
  if (!p) throw new UserError("That plan no longer exists.");
  return p;
}

async function itemFor(tx: Tx, orgId: number, itemId: number) {
  const [i] = await tx
    .select()
    .from(I)
    .where(and(eq(I.organizationId, orgId), eq(I.id, itemId), isNull(I.archivedAt)))
    .for("update");
  if (!i) throw new UserError("That item no longer exists.");
  return i;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "plan";

/** The container new plans go into (Vision 2027): the newest one not archived, made on first use. */
async function containerFor(tx: Tx, orgId: number, userId: number): Promise<number> {
  const [c] = await tx
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.organizationId, orgId), sql`${P.state} <> 'archived'`))
    .orderBy(sql`${P.startOn} DESC`, sql`${P.id} DESC`)
    .limit(1);
  if (c) return c.id;
  const y = new Date().getUTCFullYear() + 1;
  const [n] = await tx
    .insert(P)
    .values({ organizationId: orgId, key: `zeronix-vision-${y}`, name: `Zeronix Vision ${y}`, period: "year", startOn: `${y}-01-01`, endOn: `${y}-12-31`, state: "active", createdBy: userId })
    .returning({ id: P.id });
  return n.id;
}

async function nextPosition(tx: Tx, containerId: number, parentId: number | null) {
  const [{ m }] = await tx
    .select({ m: max(I.position) })
    .from(I)
    .where(and(eq(I.planId, containerId), isNull(I.archivedAt), parentId == null ? sql`${I.parentId} IS NULL` : eq(I.parentId, parentId)));
  return (m ?? -1) + 1;
}

/* ---------- plans, tasks and subtasks ---------- */

const itemFields = {
  title,
  description: text(8000).default(""),
  category: text(60).default(""),
  priority: z.enum(PRIORITIES).default("normal"),
  acceptance: text(4000).default(""),
  /** Null = no owner; on a subtask, null = the task's owner. */
  ownerId: id.nullable().default(null),
  coOwners: z.array(id).max(10).default([]),
  contributors: z.array(id).max(20).default([]),
  reviewerId: id.nullable().default(null),
  startDate: optDay.default(""),
  dueDate: optDay.default(""),
  notes: text(8000).default(""),
};

const newItemSchema = z
  .object({
    kind: z.enum(KINDS),
    /** The plan (for a task) or task (for a subtask) it goes under; none for a plan. */
    parentId: id.nullable().default(null),
    /** Add the template's steps under it (a plan's as tasks, a task's as subtasks). */
    template: text(60).default(""),
    ...itemFields,
  })
  .refine((d) => !d.startDate || !d.dueDate || d.dueDate >= d.startDate, "The deadline cannot be before the start date");
export type NewItemInput = z.input<typeof newItemSchema>;

export async function createItem(input: NewItemInput): Promise<{ id: number }> {
  const me = await assertStrategy();
  const d = parseInput(newItemSchema, input);
  const orgId = await currentOrgId();
  await checkPeople(orgId, [d.ownerId, ...d.coOwners, ...d.contributors, d.reviewerId]);
  const steps = d.template ? ((await listTemplates(orgId)).find((t) => t.key === d.template)?.steps ?? []) : [];
  const res = await inOrgTx(async (tx, org) => {
    const parent = d.parentId == null ? null : await itemFor(tx, org, d.parentId);
    const problem = parentProblem(d.kind, parent);
    if (problem) throw new UserError(problem);
    const containerId = parent ? parent.planId : await containerFor(tx, org, me.id);
    const values = { title: d.title, description: d.description, category: d.category, priority: d.priority, acceptance: d.acceptance, ownerId: d.ownerId, coOwners: d.coOwners, contributors: d.contributors, reviewerId: d.reviewerId, startDate: d.startDate, dueDate: d.dueDate, notes: d.notes, kind: d.kind };
    const [row] = await tx
      .insert(I)
      .values({ organizationId: org, planId: containerId, parentId: parent?.id ?? null, ...values, coOwners: values.coOwners.filter((c) => c !== values.ownerId), status: "not_started", position: await nextPosition(tx, containerId, parent?.id ?? null), createdBy: me.id })
      .returning({ id: I.id });
    await logEvent(tx, { orgId: org, userId: me.id, kind: "create", planId: containerId, itemId: row.id, body: `${KIND_LABEL[d.kind]} added` });
    const sub = childKind(d.kind);
    if (sub) {
      for (const [n, step] of steps.entries()) {
        // subtasks follow the task's owner (null); a plan's new tasks start with the plan's owner
        await tx.insert(I).values({ organizationId: org, planId: containerId, parentId: row.id, kind: sub, title: step, category: sub === "task" ? d.category : "", ownerId: sub === "subtask" ? null : d.ownerId, status: "not_started", position: n, createdBy: me.id });
      }
    }
    return row;
  });
  refresh();
  return { id: res.id };
}

const editItemSchema = z.object(itemFields).refine((d) => !d.startDate || !d.dueDate || d.dueDate >= d.startDate, "The deadline cannot be before the start date");
export type EditItemInput = z.input<typeof editItemSchema>;

const TRACKED = ["title", "description", "category", "priority", "acceptance", "ownerId", "coOwners", "contributors", "reviewerId", "startDate", "dueDate", "notes"] as const;
const FIELD_NAME: Record<(typeof TRACKED)[number], string> = {
  title: "name",
  description: "description",
  category: "category",
  priority: "priority",
  acceptance: "done means",
  ownerId: "responsible",
  coOwners: "also responsible",
  contributors: "contributors",
  reviewerId: "reviewer",
  startDate: "start date",
  dueDate: "deadline",
  notes: "notes",
};

export async function updateItem(itemId: number, input: EditItemInput) {
  const me = await assertStrategy();
  const d = parseInput(editItemSchema, input);
  const orgId = await currentOrgId();
  await checkPeople(orgId, [d.ownerId, ...d.coOwners, ...d.contributors, d.reviewerId]);
  await inOrgTx(async (tx, org) => {
    const cur = await itemFor(tx, org, parseInput(id, itemId));
    const next = { ...d, coOwners: d.coOwners.filter((c) => c !== d.ownerId) };
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const k of TRACKED) {
      if (JSON.stringify(cur[k] ?? null) !== JSON.stringify(next[k] ?? null)) {
        before[k] = cur[k];
        after[k] = next[k];
      }
    }
    if (!Object.keys(after).length) return;
    await tx
      .update(I)
      .set({ ...next, editedAt: new Date(), updatedAt: new Date() })
      .where(eq(I.id, cur.id));
    const keys = Object.keys(after) as (typeof TRACKED)[number][];
    await logEvent(tx, { orgId: org, userId: me.id, kind: "edit", planId: cur.planId, itemId: cur.id, body: `Changed ${keys.map((k) => FIELD_NAME[k]).join(", ")}`, before, after });
  });
  refresh();
}

type Row = typeof I.$inferSelect;

/** Writes a status with its event; returns nothing. Used for the item itself and for a task that follows its subtasks. */
async function writeStatus(tx: Tx, orgId: number, userId: number, cur: Row, status: Status, why: string, auto = false) {
  const done = status === "done";
  await tx
    .update(I)
    .set({ status, statusReason: NEEDS_REASON.includes(status) ? why : "", doneAt: done ? new Date() : null, doneBy: done ? userId : null, editedAt: new Date(), updatedAt: new Date() })
    .where(eq(I.id, cur.id));
  const reopened = cur.status === "done" ? " (reopened)" : "";
  const how = auto ? " (all its subtasks are finished)" : "";
  await logEvent(tx, {
    orgId,
    userId,
    kind: "status",
    planId: cur.planId,
    itemId: cur.id,
    body: `${STATUS_LABEL[cur.status]} → ${STATUS_LABEL[status]}${reopened}${auto && status !== "in_progress" ? how : ""}${why ? `: ${why}` : ""}`,
    before: { status: cur.status },
    after: { status },
  });
}

/** After a subtask changed, its task follows: done when every subtask is finished, back in progress when one reopens. */
async function followSubtasks(tx: Tx, orgId: number, userId: number, sub: Row) {
  if (sub.kind !== "subtask" || sub.parentId == null) return;
  const task = await itemFor(tx, orgId, sub.parentId);
  const kids = await tx
    .select({ status: I.status })
    .from(I)
    .where(and(eq(I.parentId, task.id), isNull(I.archivedAt)));
  const to = taskAfterSubtasks(task, kids, userId);
  if (to && to !== task.status) await writeStatus(tx, orgId, userId, task, to, "", true);
}

/**
 * Sets a status. "Done" on work with a reviewer (set by someone else) waits for that reviewer. Blocked, on hold and
 * cancelled need a reason; nothing is done while something under it is still open.
 */
export async function setItemStatus(itemId: number, to: Status, reason = "") {
  const me = await assertStrategy();
  let status = parseInput(z.enum(STATUSES), to);
  const why = parseInput(text(1000), reason);
  await inOrgTx(async (tx, orgId) => {
    const cur = await itemFor(tx, orgId, parseInput(id, itemId));
    if (status === "done") status = doneStatus(cur.reviewerId, me.id);
    if (cur.status === status) return;
    if (status === "review" && cur.status === "review") return;
    const children = await tx
      .select({ status: I.status })
      .from(I)
      .where(and(eq(I.parentId, cur.id), isNull(I.archivedAt)));
    const problem = statusProblem(status, why, children);
    if (problem) throw new UserError(problem);
    await writeStatus(tx, orgId, me.id, cur, status, why);
    await followSubtasks(tx, orgId, me.id, { ...cur, status });
  });
  refresh();
}

/** The reviewer confirms work waiting for review (done), or sends it back with a reason (in progress). */
export async function reviewItem(itemId: number, ok: boolean, reason = "") {
  const me = await assertStrategy();
  const why = parseInput(text(1000), reason);
  await inOrgTx(async (tx, orgId) => {
    const cur = await itemFor(tx, orgId, parseInput(id, itemId));
    if (cur.status !== "review") throw new UserError("This is not waiting for a review.");
    if (cur.reviewerId !== me.id) throw new UserError("Only its reviewer can confirm it.");
    if (!ok && !why.trim()) throw new UserError("Say what is missing, so the owner knows.");
    await writeStatus(tx, orgId, me.id, cur, ok ? "done" : "in_progress", ok ? "" : why);
    await logEvent(tx, { orgId, userId: me.id, kind: "review", planId: cur.planId, itemId: cur.id, body: ok ? "Review: confirmed done" : `Review: sent back: ${why}` });
    await followSubtasks(tx, orgId, me.id, { ...cur, status: ok ? "done" : "in_progress" });
  });
  refresh();
}

/** Moves an item one place up or down among its siblings. */
export async function moveItem(itemId: number, dir: "up" | "down") {
  await assertStrategy();
  const d = parseInput(z.enum(["up", "down"]), dir);
  await inOrgTx(async (tx, orgId) => {
    const cur = await itemFor(tx, orgId, parseInput(id, itemId));
    const sibs = await tx
      .select({ id: I.id, position: I.position })
      .from(I)
      .where(and(eq(I.planId, cur.planId), isNull(I.archivedAt), cur.parentId == null ? sql`${I.parentId} IS NULL` : eq(I.parentId, cur.parentId)))
      .orderBy(asc(I.position), asc(I.id));
    const at = sibs.findIndex((s) => s.id === cur.id);
    const to = d === "up" ? at - 1 : at + 1;
    if (at < 0 || to < 0 || to >= sibs.length) return;
    [sibs[at], sibs[to]] = [sibs[to], sibs[at]];
    for (const [n, s] of sibs.entries()) if (s.position !== n) await tx.update(I).set({ position: n }).where(eq(I.id, s.id));
  });
  refresh();
}

/** Removes an item and everything under it from the pages. Nothing is deleted: it is archived with its history. */
export async function removeItem(itemId: number): Promise<{ parentId: number | null }> {
  const me = await assertStrategy();
  const res = await inOrgTx(async (tx, orgId) => {
    const cur = await itemFor(tx, orgId, parseInput(id, itemId));
    await tx.execute(sql`
      WITH RECURSIVE t AS (SELECT id FROM strategy_items WHERE id = ${cur.id} UNION ALL SELECT c.id FROM strategy_items c JOIN t ON c.parent_id = t.id)
      UPDATE strategy_items SET archived_at = now(), updated_at = now() WHERE id IN (SELECT id FROM t) AND archived_at IS NULL`);
    await logEvent(tx, { orgId, userId: me.id, kind: "edit", planId: cur.planId, itemId: cur.id, body: `${KIND_LABEL[cur.kind as Kind]} removed: ${cur.title}` });
    await audit(tx, { userId: me.id, orgId, action: "strategy.remove", entity: "strategy_items", entityId: cur.id, summary: `${KIND_LABEL[cur.kind as Kind]} removed: ${cur.title}` });
    if (cur.kind === "subtask") await followSubtasks(tx, orgId, me.id, cur);
    return { parentId: cur.parentId };
  });
  refresh();
  return res;
}

export async function addComment(itemId: number, body: string) {
  const me = await assertStrategy();
  const b = parseInput(z.string().trim().min(1, "Write something first").max(4000), body);
  await inOrgTx(async (tx, orgId) => {
    const cur = await itemFor(tx, orgId, parseInput(id, itemId));
    await logEvent(tx, { orgId, userId: me.id, kind: "comment", planId: cur.planId, itemId: cur.id, body: b });
  });
  refresh();
}

/** Deletes an attachment or piece of evidence (the upload itself is /api/strategy/files). */
export async function deleteStrategyFile(fileId: number) {
  const me = await assertStrategy();
  const F = schema.strategyFiles;
  const stored = await inOrgTx(async (tx, orgId) => {
    const [f] = await tx
      .delete(F)
      .where(and(eq(F.organizationId, orgId), eq(F.id, parseInput(id, fileId))))
      .returning();
    if (!f) throw new UserError("That file no longer exists.");
    const [it] = await tx.select({ planId: I.planId }).from(I).where(eq(I.id, f.itemId));
    await logEvent(tx, { orgId, userId: me.id, kind: "file", planId: it?.planId, itemId: f.itemId, body: `${f.kind === "evidence" ? "Evidence" : "File"} removed: ${f.name}` });
    return f.storedName;
  });
  await removeStoredFile(stored);
  refresh();
}

/* ---------- templates ---------- */

const templateSchema = z.object({
  label: text(80).min(1, "Give the template a name"),
  description: text(300).default(""),
  steps: z.array(text(200).min(1)).max(30).default([]),
  enabled: z.boolean().default(true),
});
export type TemplateInput = z.input<typeof templateSchema>;

/** Adds a template (no id) or changes one. Its version goes up when its steps change. */
export async function saveTemplate(templateId: number | null, input: TemplateInput) {
  const me = await assertStrategy();
  const d = parseInput(templateSchema, input);
  const T = schema.strategyTemplates;
  await inOrgTx(async (tx, orgId) => {
    if (templateId == null) {
      const base = slug(d.label).replace(/-/g, "_").slice(0, 40) || "template";
      const taken = new Set((await tx.select({ key: T.key }).from(T).where(eq(T.organizationId, orgId))).map((r) => r.key));
      let key = base;
      for (let n = 2; taken.has(key); n++) key = `${base}_${n}`;
      const [{ m }] = await tx.select({ m: max(T.position) }).from(T).where(eq(T.organizationId, orgId));
      await tx.insert(T).values({ organizationId: orgId, key, group: "work", label: d.label, description: d.description, defaultTasks: d.steps, enabled: d.enabled, position: (m ?? 0) + 1 });
      await audit(tx, { userId: me.id, orgId, action: "strategy.template_add", entity: "strategy_templates", summary: `Template added: ${d.label}` });
      return;
    }
    const [cur] = await tx
      .select()
      .from(T)
      .where(and(eq(T.organizationId, orgId), eq(T.id, parseInput(id, templateId))));
    if (!cur) throw new UserError("That template no longer exists.");
    const changed = JSON.stringify(cur.defaultTasks) !== JSON.stringify(d.steps) || cur.label !== d.label || cur.description !== d.description || cur.enabled !== d.enabled;
    if (!changed) return;
    await tx
      .update(T)
      .set({ label: d.label, description: d.description, defaultTasks: d.steps, enabled: d.enabled, version: cur.version + 1, updatedAt: new Date() })
      .where(eq(T.id, cur.id));
  });
  refresh();
}

/** Business pulse settings: the monthly sales target (AED before VAT, 0 = none) and the word that marks Eazytime lines. */
export async function savePulseSettings(input: { target: number; eazytime: string }) {
  await assertStrategy();
  const d = parseInput(z.object({ target: z.number().min(0, "The target cannot be below zero").max(1e9), eazytime: z.string().trim().max(60) }), input);
  await setSetting("strategy_sales_target", d.target > 0 ? String(Math.round(d.target)) : "");
  await setSetting("strategy_eazytime_match", d.eazytime);
  refresh();
}

/* ---------- KPIs ---------- */

const metricSchema = z.object({
  name: title,
  unit: text(20).default(""),
  kind: z.enum(["lead", "lag"]).default("lag"),
  source: text(60).default("manual"),
  period: z.enum(["week", "month", "quarter", "year"]).default("month"),
  baseline: z.number().nullable().default(null),
  target: z.number().nullable().default(null),
  direction: z.enum(["up", "down"]).default("up"),
  ownerId: id.nullable().default(null),
  planId: id.nullable().default(null),
  itemId: id.nullable().default(null),
  notes: text(2000).default(""),
});
export type MetricInput = z.input<typeof metricSchema>;

export async function saveMetric(metricId: number | null, input: MetricInput) {
  const me = await assertStrategy();
  const d = parseInput(metricSchema, input);
  const orgId = await currentOrgId();
  await checkPeople(orgId, [d.ownerId]);
  const M = schema.strategyMetrics;
  await inOrgTx(async (tx, org) => {
    if (d.planId) await planFor(tx, org, d.planId);
    if (d.itemId) await itemFor(tx, org, d.itemId);
    if (metricId == null) {
      const base = slug(d.name).replace(/-/g, "_");
      const taken = new Set((await tx.select({ key: M.key }).from(M).where(eq(M.organizationId, org))).map((r) => r.key));
      let key = base;
      for (let n = 2; taken.has(key); n++) key = `${base}_${n}`;
      const [{ m }] = await tx.select({ m: max(M.position) }).from(M).where(eq(M.organizationId, org));
      await tx.insert(M).values({ organizationId: org, key, ...d, position: (m ?? 0) + 1 });
    } else {
      const res = await tx
        .update(M)
        .set({ ...d, updatedAt: new Date() })
        .where(and(eq(M.organizationId, org), eq(M.id, parseInput(id, metricId))))
        .returning({ id: M.id });
      if (!res.length) throw new UserError("That KPI no longer exists.");
    }
    await audit(tx, { userId: me.id, orgId: org, action: "strategy.kpi", entity: "strategy_metrics", entityId: metricId, summary: `KPI ${metricId ? "changed" : "added"}: ${d.name}` });
  });
  refresh();
}

export async function deleteMetric(metricId: number) {
  const me = await assertStrategy();
  await inOrgTx(async (tx, orgId) => {
    const M = schema.strategyMetrics;
    const res = await tx
      .delete(M)
      .where(and(eq(M.organizationId, orgId), eq(M.id, parseInput(id, metricId))))
      .returning({ name: M.name });
    if (!res.length) throw new UserError("That KPI no longer exists.");
    await audit(tx, { userId: me.id, orgId, action: "strategy.kpi_delete", entity: "strategy_metrics", entityId: metricId, summary: `KPI deleted: ${res[0].name}` });
  });
  refresh();
}

/* ---------- import a plan file (lib/strategy/import.ts) ---------- */

/** Thrown to roll a check back after it ran the whole import. */
class CheckOnly extends Error {
  constructor(readonly report: ImportReport) {
    super("check only");
  }
}

const importOptions = z.object({
  roles: z.record(z.string().max(20), id.nullable()).default({}),
  monthEndDue: z.boolean().default(false),
});
export type ImportInput = z.input<typeof importOptions>;

/**
 * Checks (`check: true`, nothing is saved) or applies a plan file. Both run the same import in one transaction; the
 * check rolls it back, so its report is exactly what applying would do. Applying keeps the role mapping for next time.
 */
export async function importPlan(text: string, input: ImportInput, opts: { check: boolean }): Promise<ImportReport> {
  const me = await assertStrategy();
  if (typeof text !== "string" || text.length > 5_000_000) throw new UserError("The file is too large.");
  const seed = parseSeed(text);
  const o = parseInput(importOptions, input);
  const orgId = await currentOrgId();
  const ids = new Set((await founders(orgId)).map((f) => f.id));
  try {
    const report = await inOrgTx(async (tx, org) => {
      const r = await importSeed(tx, org, me.id, seed, o, text, ids);
      if (opts.check) throw new CheckOnly(r);
      const [plan] = await tx.select({ id: P.id }).from(P).where(and(eq(P.organizationId, org), eq(P.key, seed.plan_key)));
      await tx.insert(schema.strategyImports).values({ organizationId: org, planKey: seed.plan_key, fileHash: r.fileHash, summary: { items: r.items, kpis: r.kpis, counts: r.counts, roles: o.roles, monthEndDue: o.monthEndDue }, userId: me.id });
      await logEvent(tx, { orgId: org, userId: me.id, kind: "import", planId: plan.id, body: `Imported ${seed.name}: ${r.items.added} added, ${r.items.updated} updated, ${r.items.archived} archived, ${r.items.kept.length} kept as changed in the app` });
      await audit(tx, { userId: me.id, orgId: org, action: "strategy.import", entity: "strategy_plans", entityId: plan.id, summary: `${seed.plan_key}: ${r.items.added} added, ${r.items.updated} updated, ${r.items.kept.length} kept` });
      return r;
    });
    await setSetting("strategy_roles", JSON.stringify(o.roles));
    refresh();
    return report;
  } catch (e) {
    if (e instanceof CheckOnly) return e.report;
    throw e;
  }
}
