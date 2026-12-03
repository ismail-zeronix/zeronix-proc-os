import "server-only";
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db, schema } from "@/db";
import { STARTER_TEMPLATES } from "./templates";
import type { Kind, Priority, Status } from "./model";
import type { PItem } from "./progress";

/**
 * Reads for the Strategy pages: plan › task › subtask (STRATEGY.md). Every read takes the organisation id. Archived
 * rows (the old levels, and items a re-import dropped) and everything in an archived container never show.
 */

const P = schema.strategyPlans;
const I = schema.strategyItems;

export interface ItemRow extends PItem {
  kind: Kind;
  title: string;
  description: string;
  category: string;
  priority: Priority;
  acceptance: string;
  /** The owner set on the row: null on a subtask = the task's owner (ownerId is then the task's). */
  ownOwnerId: number | null;
  ownerRoleKey: string;
  coOwners: number[];
  contributors: number[];
  reviewerId: number | null;
  startDate: string | null;
  notes: string;
  statusReason: string;
  doneAt: Date | null;
  position: number;
  createdAt: Date;
}

const itemCols = {
  id: I.id,
  parentId: I.parentId,
  kind: I.kind,
  title: I.title,
  description: I.description,
  category: I.category,
  priority: I.priority,
  acceptance: I.acceptance,
  ownerId: I.ownerId,
  ownerRoleKey: I.ownerRoleKey,
  coOwners: I.coOwners,
  contributors: I.contributors,
  reviewerId: I.reviewerId,
  startDate: I.startDate,
  dueDate: I.dueDate,
  notes: I.notes,
  weight: I.weight,
  status: I.status,
  statusReason: I.statusReason,
  doneAt: I.doneAt,
  doneDay: sql<string | null>`(${I.doneAt} AT TIME ZONE 'Asia/Dubai')::date::text`,
  position: I.position,
  createdAt: I.createdAt,
};

type Raw = Omit<ItemRow, "ownOwnerId">;

/** A subtask with no owner of its own is its task's: ownerId becomes the effective owner. */
function withOwners(rows: Raw[]): ItemRow[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return rows.map((r) => {
    const parent = r.kind === "subtask" && r.ownerId == null && r.parentId != null ? byId.get(r.parentId) : undefined;
    return { ...r, ownOwnerId: r.ownerId, ownerId: parent ? parent.ownerId : r.ownerId };
  });
}

/** Items sorted so every parent comes before its children, siblings in their own order. */
export function treeOrder<T extends { id: number; parentId: number | null }>(rows: T[]): T[] {
  const kids = new Map<number | null, T[]>();
  for (const r of rows) kids.set(r.parentId, [...(kids.get(r.parentId) ?? []), r]);
  const out: T[] = [];
  const walk = (parent: number | null) => {
    for (const r of kids.get(parent) ?? []) {
      out.push(r);
      walk(r.id);
    }
  };
  walk(null);
  return out;
}

/** Every live plan, task and subtask, in tree order. Zeronix has a few hundred. */
export const allItems = cache(async (orgId: number): Promise<ItemRow[]> => {
  const rows = await db
    .select(itemCols)
    .from(I)
    .innerJoin(P, eq(P.id, I.planId))
    .where(and(eq(I.organizationId, orgId), isNull(I.archivedAt), ne(P.state, "archived"), inArray(I.kind, ["plan", "task", "subtask"])))
    .orderBy(asc(I.position), asc(I.id));
  return withOwners(treeOrder(rows as Raw[]));
});

export async function getItem(orgId: number, id: number): Promise<ItemRow | null> {
  return (await allItems(orgId)).find((i) => i.id === id) ?? null;
}

/** The container new plans go into: the newest one not archived (Vision 2027). Null before anything exists. */
export async function currentContainer(orgId: number): Promise<{ id: number; name: string; startOn: string; endOn: string } | null> {
  const [p] = await db
    .select({ id: P.id, name: P.name, startOn: P.startOn, endOn: P.endOn })
    .from(P)
    .where(and(eq(P.organizationId, orgId), ne(P.state, "archived")))
    .orderBy(desc(P.startOn), desc(P.id))
    .limit(1);
  return p ?? null;
}

export interface Person {
  id: number;
  name: string;
}

/** The founders: active admins and users with the Founder switch. Only they can own strategy work. */
export const founders = cache(async (orgId: number): Promise<Person[]> => {
  return db
    .select({ id: schema.users.id, name: schema.users.name })
    .from(schema.users)
    .where(and(eq(schema.users.organizationId, orgId), or(eq(schema.users.role, "admin"), eq(schema.users.isFounder, true)), eq(schema.users.isActive, true)))
    .orderBy(asc(schema.users.name));
});

/** Names of everyone who appears on strategy records (owners may have left since). */
export async function peopleById(ids: number[]): Promise<Map<number, string>> {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return new Map();
  const rows = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, uniq));
  return new Map(rows.map((r) => [r.id, r.name]));
}

export interface EventRow {
  id: number;
  kind: string;
  body: string;
  userName: string | null;
  at: Date;
}

export async function itemEvents(orgId: number, itemId: number): Promise<EventRow[]> {
  return db
    .select({ id: schema.strategyEvents.id, kind: schema.strategyEvents.kind, body: schema.strategyEvents.body, userName: schema.users.name, at: schema.strategyEvents.at })
    .from(schema.strategyEvents)
    .leftJoin(schema.users, eq(schema.users.id, schema.strategyEvents.userId))
    .where(and(eq(schema.strategyEvents.organizationId, orgId), eq(schema.strategyEvents.itemId, itemId)))
    .orderBy(desc(schema.strategyEvents.at), desc(schema.strategyEvents.id))
    .limit(200);
}

export interface FileRow {
  id: number;
  kind: "file" | "evidence";
  name: string;
  size: number;
  uploadedBy: string | null;
  createdAt: Date;
}

export async function itemFiles(orgId: number, itemId: number): Promise<FileRow[]> {
  const F = schema.strategyFiles;
  return db
    .select({ id: F.id, kind: F.kind, name: F.name, size: F.size, uploadedBy: schema.users.name, createdAt: F.createdAt })
    .from(F)
    .leftJoin(schema.users, eq(schema.users.id, F.uploadedBy))
    .where(and(eq(F.organizationId, orgId), eq(F.itemId, itemId)))
    .orderBy(desc(F.createdAt));
}

/* ---------- templates ---------- */

export interface TemplateRow {
  id: number;
  key: string;
  label: string;
  description: string;
  steps: string[];
  enabled: boolean;
}

/** Adds the starter templates that are missing (a key already there is never changed, except an untouched empty one). */
export const ensureTemplates = cache(async (orgId: number): Promise<void> => {
  const T = schema.strategyTemplates;
  const have = await db.select({ key: T.key, version: T.version, steps: T.defaultTasks }).from(T).where(eq(T.organizationId, orgId));
  const byKey = new Map(have.map((h) => [h.key, h]));
  const missing = STARTER_TEMPLATES.filter((t) => !byKey.has(t.key));
  if (missing.length)
    await db
      .insert(T)
      .values(missing.map((t) => ({ organizationId: orgId, key: t.key, group: "work", label: t.label, description: t.description, defaultTasks: t.steps, position: STARTER_TEMPLATES.indexOf(t) })))
      .onConflictDoNothing();
  // starter rows from before 2026-12-03 that nobody edited and that had no steps get the usual ones
  for (const t of STARTER_TEMPLATES) {
    const h = byKey.get(t.key);
    if (h && h.version === 1 && h.steps.length === 0) await db.update(T).set({ defaultTasks: t.steps, position: STARTER_TEMPLATES.indexOf(t) }).where(and(eq(T.organizationId, orgId), eq(T.key, t.key)));
  }
});

export const listTemplates = cache(async (orgId: number): Promise<TemplateRow[]> => {
  await ensureTemplates(orgId);
  const T = schema.strategyTemplates;
  return db
    .select({ id: T.id, key: T.key, label: T.label, description: T.description, steps: T.defaultTasks, enabled: T.enabled })
    .from(T)
    .where(eq(T.organizationId, orgId))
    .orderBy(desc(T.enabled), asc(T.position), asc(T.id));
});

/* ---------- KPIs ---------- */

export interface MetricRow {
  id: number;
  key: string;
  name: string;
  unit: string;
  kind: "lead" | "lag";
  source: string;
  period: "week" | "month" | "quarter" | "year";
  baseline: number | null;
  target: number | null;
  direction: "up" | "down";
  ownerId: number | null;
  ownerName: string | null;
  notes: string;
}

export async function listMetrics(orgId: number): Promise<MetricRow[]> {
  const M = schema.strategyMetrics;
  return db
    .select({
      id: M.id,
      key: M.key,
      name: M.name,
      unit: M.unit,
      kind: M.kind,
      source: M.source,
      period: M.period,
      baseline: M.baseline,
      target: M.target,
      direction: M.direction,
      ownerId: M.ownerId,
      ownerName: schema.users.name,
      notes: M.notes,
    })
    .from(M)
    .leftJoin(schema.users, eq(schema.users.id, M.ownerId))
    .where(eq(M.organizationId, orgId))
    .orderBy(asc(M.position), asc(M.id));
}

export type { Status };
