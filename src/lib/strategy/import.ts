import "server-only";
import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/db";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { monthEnd, type Kind } from "./model";

/**
 * Import of a plan file (strategy-seed/Zeronix_Vision_2027_Internal_Seed.json, schema 1.0). See STRATEGY.md.
 * - The file has five levels; the app has three. Its pillars are merged into a few plans (PLAN_GROUPS), its
 *   initiatives become tasks, its tasks subtasks, and its smallest steps a list in the subtask's notes. Its
 *   observations become tasks too, under the plan they belong to.
 * - The same code runs for the check and for real: the check runs inside a transaction that is rolled back, so what it
 *   reports is exactly what applying would do. No notifications (Strategy sends none).
 * - Idempotent: items match on their file id, KPIs on their key. A re-import updates only what nobody changed in the
 *   app (strategy_items.edited_at is null), lists what it kept, and archives untouched items the file no longer has.
 */

const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "a month like 2027-01");
const id = z.string().trim().min(1).max(60);
const role = z.string().trim().max(20).nullable().optional();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
const weight = z.number().int().positive().max(100).default(1);

const subtask = z.object({ id, title: z.string().trim().min(1).max(300), proposed_owner_role: role, status: z.string().optional(), weight, due_date: day, evidence_required: z.boolean().optional() });
const task = z.object({ id, title: z.string().trim().min(1).max(300), proposed_owner_role: role, status: z.string().optional(), weight, due_date: day, reviewer_role: role, subtasks: z.array(subtask).default([]) });
const initiative = z.object({
  id,
  pillar_id: id,
  objective_id: id,
  title: z.string().trim().min(1).max(300),
  proposed_owner_role: role,
  planned_period: period.nullable().optional(),
  due_date: day,
  status: z.string().optional(),
  weight,
  acceptance_criteria: z.string().max(4000).nullable().optional(),
  reviewer_role: role,
  tasks: z.array(task).default([]),
});

export const seedSchema = z.object({
  schema_version: z.literal("1.0", { message: "This importer reads schema_version 1.0" }),
  plan_key: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(300),
  start_period: period,
  end_period: period,
  roles: z.array(z.object({ key: z.string().trim().min(1).max(20), label: z.string().max(200).default(""), user_id: z.number().int().nullable().optional() })).default([]),
  templates: z.array(z.object({ key: z.string(), name: z.string().trim().min(1).max(80), fields: z.array(z.object({ label: z.string().trim().min(1).max(80), type: z.string(), required: z.boolean().optional() })).default([]), version: z.number().optional(), enabled: z.boolean().default(true) })).default([]),
  pillars: z.array(z.object({ id, name: z.string().trim().min(1).max(300) })),
  objectives: z.array(z.object({ id, pillar_id: id, title: z.string().trim().min(1).max(300), status: z.string().optional(), success_criteria: z.string().max(4000).nullable().optional() })),
  initiatives: z.array(initiative),
  metrics: z.array(z.object({ name: z.string().trim().min(1).max(300), definition: z.string().max(2000).default(""), source: z.string().max(200).default(""), proposed_owner_role: role, baseline: z.number().nullable().optional(), target: z.number().nullable().optional(), cadence: z.string().default("monthly") })).default([]),
  observations: z.array(z.object({ title: z.string().trim().min(1).max(300), type: z.string().trim().min(1), description: z.string().max(8000).default(""), status: z.string().optional(), visibility: z.string().optional(), provenance: z.string().max(200).default("") })).default([]),
});
export type Seed = z.output<typeof seedSchema>;

/** Reads the pasted text: a sentence for the person when it is not JSON or not the expected shape. */
export function parseSeed(text: string): Seed {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new UserError(`This is not valid JSON: ${(e as Error).message}. Paste the whole file, from the first { to the last }.`);
  }
  const r = seedSchema.safeParse(raw);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new UserError(`The file does not match the plan format at ${i.path.join(".") || "the top"}: ${i.message}`);
  }
  return r.data;
}

/** Problems that stop an import: duplicate ids, references to nothing, unknown roles or types. */
export function seedProblems(s: Seed): string[] {
  const out: string[] = [];
  const tasks = s.initiatives.flatMap((i) => i.tasks);
  const subs = tasks.flatMap((t) => t.subtasks);
  const ids = [...s.pillars.map((p) => p.id), ...s.objectives.map((o) => o.id), ...s.initiatives.map((i) => i.id), ...tasks.map((t) => t.id), ...subs.map((x) => x.id)];
  const seen = new Set<string>();
  for (const i of ids) {
    if (seen.has(i)) out.push(`Id ${i} is used twice.`);
    seen.add(i);
  }
  const pillars = new Set(s.pillars.map((p) => p.id));
  const objectives = new Map(s.objectives.map((o) => [o.id, o]));
  for (const o of s.objectives) if (!pillars.has(o.pillar_id)) out.push(`Objective ${o.id} points at pillar ${o.pillar_id}, which is not in the file.`);
  for (const i of s.initiatives) {
    const o = objectives.get(i.objective_id);
    if (!o) out.push(`Initiative ${i.id} points at objective ${i.objective_id}, which is not in the file.`);
    else if (o.pillar_id !== i.pillar_id) out.push(`Initiative ${i.id} names pillar ${i.pillar_id}, but its objective sits under ${o.pillar_id}.`);
  }
  const roles = new Set(s.roles.map((r) => r.key));
  const used = [...s.initiatives, ...tasks, ...subs, ...s.metrics].flatMap((x) => [x.proposed_owner_role, "reviewer_role" in x ? x.reviewer_role : null]).filter((r): r is string => !!r);
  for (const r of new Set(used)) if (!roles.has(r)) out.push(`Role ${r} is used but not listed under roles.`);
  const types = new Set(s.templates.map((t) => t.name.toLowerCase()));
  for (const o of s.observations) if (!types.has(o.type.toLowerCase())) out.push(`Observation “${o.title}” has type ${o.type}, which is not one of the file's templates.`);
  if (s.end_period < s.start_period) out.push("The plan ends before it starts.");
  return out;
}

/**
 * How the file's pillars become plans (owner's choice, 2026-12-03): six plans with one main founder each. A pillar
 * not named here becomes a plan of its own.
 */
export const PLAN_GROUPS: { id: string; name: string; category: string; role: string; pillars: string[] }[] = [
  { id: "plan-governance", name: "Governance & Risk", category: "change", role: "STR", pillars: ["governance", "risk & compliance"] },
  { id: "plan-finance", name: "Finance & Operations", category: "finance", role: "STR", pillars: ["finance", "operations"] },
  { id: "plan-sales", name: "Sales & Purchase", category: "sales", role: "COM", pillars: ["sales", "purchase"] },
  { id: "plan-marketing", name: "Marketing & Market Intelligence", category: "marketing", role: "STR", pillars: ["marketing", "market intelligence"] },
  { id: "plan-product", name: "Product, Services & Partnerships", category: "product", role: "SW", pillars: ["product", "services", "partnerships"] },
  { id: "plan-hiring", name: "Hiring", category: "hiring", role: "STR", pillars: ["hiring"] },
];

/** The category (template key) of the tasks of each pillar. */
const PILLAR_CATEGORY: Record<string, string> = {
  governance: "change",
  "risk & compliance": "change",
  finance: "finance",
  operations: "change",
  sales: "sales",
  purchase: "purchase",
  marketing: "marketing",
  "market intelligence": "marketing",
  product: "product",
  services: "service",
  partnerships: "partnership",
  hiring: "hiring",
};

/** Where each observation goes, by its title; the rest go to the first plan. */
const OBSERVATION_PLAN: Record<string, string> = {
  "monthly margin visibility": "plan-finance",
  "inconsistent os adoption": "plan-finance",
  "commercial channel capabilities": "plan-governance",
  "reactive sales cadence": "plan-sales",
  "software founder availability": "plan-product",
};
const OBSERVATION_CATEGORY: Record<string, string> = { weakness: "weakness", suggestion: "suggestion", "things to change": "change" };

export interface ImportOptions {
  /** Role key → founder (user id); null = no owner. Roles not hired yet get an interim founder here. */
  roles: Record<string, number | null>;
  /** Give each task the last day of its planned month as its deadline. */
  monthEndDue: boolean;
}

export interface ImportReport {
  plan: { key: string; name: string; exists: boolean; startOn: string; endOn: string };
  counts: { plans: number; tasks: number; subtasks: number; kpis: number };
  items: { added: number; updated: number; unchanged: number; archived: number; kept: { externalId: string; title: string }[] };
  kpis: { added: number; updated: number };
  roles: { key: string; label: string; userId: number | null; items: number; kpis: number }[];
  plans: { name: string; tasks: number; role: string }[];
  dueDatesSet: number;
  fileHash: string;
}

const slug = (s: string, sep = "-") =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, sep)
    .replace(new RegExp(`^\\${sep}+|\\${sep}+$`, "g"), "")
    .slice(0, 60);

/** JSON with object keys sorted: Postgres jsonb hands keys back in its own order, so plain JSON.stringify calls equal values different. */
const canon = (v: unknown): string => JSON.stringify(v ?? null, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

const firstOf = (p: string) => `${p}-01`;

/** One row the import writes. */
export interface Row {
  ext: string;
  kind: Kind;
  parent: string | null;
  title: string;
  description: string;
  category: string;
  acceptance: string;
  role: string | null;
  start: string | null;
  due: string | null;
  notes: string;
  position: number;
}

/** The file's five levels as plan › task › subtask rows (pure, so the tests pin the mapping down). */
export function seedRows(s: Seed, opts: Pick<ImportOptions, "monthEndDue">): Row[] {
  const startOn = firstOf(s.start_period);
  const endOn = monthEnd(firstOf(s.end_period));
  const pillarName = new Map(s.pillars.map((p) => [p.id, p.name.toLowerCase()]));
  const groups = [...PLAN_GROUPS];
  for (const p of s.pillars) if (!groups.some((g) => g.pillars.includes(p.name.toLowerCase()))) groups.push({ id: `plan-${slug(p.name)}`, name: p.name, category: "", role: "", pillars: [p.name.toLowerCase()] });
  const groupOf = (pillarId: string) => groups.find((g) => g.pillars.includes(pillarName.get(pillarId) ?? ""))!;
  const used = groups.filter((g) => s.pillars.some((p) => g.pillars.includes(p.name.toLowerCase())));

  const rows: Row[] = [];
  used.forEach((g, n) => {
    const names = s.pillars.filter((p) => g.pillars.includes(p.name.toLowerCase())).map((p) => p.name);
    const objectives = s.objectives.filter((o) => names.includes(s.pillars.find((p) => p.id === o.pillar_id)?.name ?? ""));
    rows.push({
      ext: g.id,
      kind: "plan",
      parent: null,
      title: g.name,
      description: `${s.name}: ${names.join(", ")}.`,
      category: g.category,
      acceptance: "",
      role: g.role || null,
      start: startOn,
      due: endOn,
      notes: objectives.map((o) => `- ${o.title}${o.success_criteria ? `: ${o.success_criteria}` : ""}`).join("\n"),
      position: n,
    });
  });
  const counter = new Map<string, number>();
  const next = (g: string) => {
    const v = counter.get(g) ?? 0;
    counter.set(g, v + 1);
    return v;
  };
  for (const i of s.initiatives) {
    const g = groupOf(i.pillar_id);
    const month = i.planned_period ?? null;
    const due = i.due_date ?? (opts.monthEndDue && month ? monthEnd(firstOf(month)) : null);
    rows.push({
      ext: i.id,
      kind: "task",
      parent: g.id,
      title: i.title,
      description: "",
      category: PILLAR_CATEGORY[pillarName.get(i.pillar_id) ?? ""] ?? g.category,
      acceptance: i.acceptance_criteria ?? "",
      role: i.proposed_owner_role ?? null,
      start: month ? firstOf(month) : null,
      due,
      notes: "",
      position: next(g.id),
    });
    i.tasks.forEach((t, m) =>
      rows.push({
        ext: t.id,
        kind: "subtask",
        parent: i.id,
        title: t.title,
        description: "",
        category: "",
        acceptance: "",
        // a subtask of the task's own owner follows the task (null = inherit)
        role: t.proposed_owner_role && t.proposed_owner_role !== i.proposed_owner_role ? t.proposed_owner_role : null,
        start: null,
        due: t.due_date ?? null,
        notes: t.subtasks.map((x) => `- ${x.title}`).join("\n"),
        position: m,
      }),
    );
  }
  for (const o of s.observations) {
    const g = used.find((x) => x.id === OBSERVATION_PLAN[o.title.toLowerCase()]) ?? used[0];
    if (!g) break;
    rows.push({
      ext: `obs-${slug(o.title)}`,
      kind: "task",
      parent: g.id,
      title: o.title,
      description: o.description,
      category: OBSERVATION_CATEGORY[o.type.toLowerCase()] ?? "change",
      acceptance: "",
      role: g.role || null,
      start: null,
      due: null,
      notes: o.provenance ? `Source: ${o.provenance}` : "",
      position: next(g.id),
    });
  }
  return rows;
}

/**
 * Brings the file into the database inside `tx`. The caller decides whether the transaction is kept (apply) or rolled
 * back (check). Throws UserError for anything that must stop the import.
 */
export async function importSeed(tx: Tx, orgId: number, userId: number, s: Seed, opts: ImportOptions, text: string, founderIds: Set<number>): Promise<ImportReport> {
  const problems = seedProblems(s);
  if (problems.length) throw new UserError(problems.slice(0, 5).join(" "));
  for (const [k, v] of Object.entries(opts.roles)) if (v != null && !founderIds.has(v)) throw new UserError(`Role ${k} can only be given to a founder.`);
  const owner = (r: string | null | undefined) => (r ? (opts.roles[r] ?? null) : null);

  const startOn = firstOf(s.start_period);
  const endOn = monthEnd(firstOf(s.end_period));
  const fileHash = createHash("sha256").update(text).digest("hex");

  /* ---- the container (one per file: Vision 2027) ---- */
  const P = schema.strategyPlans;
  let [container] = await tx
    .select()
    .from(P)
    .where(and(eq(P.organizationId, orgId), eq(P.key, s.plan_key)))
    .for("update");
  const exists = !!container;
  if (!container) [container] = await tx.insert(P).values({ organizationId: orgId, key: s.plan_key, name: s.name, period: "custom", startOn, endOn, state: "active", createdBy: userId }).returning();
  else await tx.update(P).set({ name: s.name, startOn, endOn, state: "active", updatedAt: new Date() }).where(eq(P.id, container.id));

  /* ---- the items ---- */
  const I = schema.strategyItems;
  const rows = seedRows(s, opts);
  // archived rows too: one the file has again comes back instead of clashing with its file id
  const current = await tx.select().from(I).where(eq(I.planId, container.id));
  const byExt = new Map(current.filter((r) => r.externalId).map((r) => [r.externalId!, r]));
  const idOf = new Map<string, number>();
  const items = { added: 0, updated: 0, unchanged: 0, archived: 0, kept: [] as { externalId: string; title: string }[] };
  let dueDatesSet = 0;

  for (const r of rows) {
    const parentId = r.parent == null ? null : (idOf.get(r.parent) ?? byExt.get(r.parent)?.id ?? null);
    if (r.parent != null && parentId == null) throw new UserError(`${r.ext} has no parent to sit under.`);
    const values = {
      title: r.title,
      description: r.description,
      category: r.category,
      acceptance: r.acceptance,
      ownerRoleKey: r.role ?? "",
      ownerId: owner(r.role),
      startDate: r.start,
      dueDate: r.due,
      notes: r.notes,
    };
    const cur = byExt.get(r.ext);
    if (!cur) {
      const [row] = await tx
        .insert(I)
        .values({ organizationId: orgId, planId: container.id, parentId, kind: r.kind, externalId: r.ext, ...values, status: "not_started", position: r.position, createdBy: userId })
        .returning({ id: I.id });
      idOf.set(r.ext, row.id);
      items.added++;
      if (values.dueDate) dueDatesSet++;
      continue;
    }
    idOf.set(r.ext, cur.id);
    if (cur.archivedAt) {
      await tx
        .update(I)
        .set({ ...values, kind: r.kind, parentId, position: r.position, archivedAt: null, updatedAt: new Date() })
        .where(eq(I.id, cur.id));
      items.updated++;
      continue;
    }
    if (cur.kind !== r.kind) throw new UserError(`${r.ext} is a ${cur.kind} here but a ${r.kind} in the file.`);
    if (cur.editedAt) {
      // changed in the app since: the app wins, and the founders see that it was kept (it still moves to its plan)
      if (cur.parentId !== parentId) await tx.update(I).set({ parentId, updatedAt: new Date() }).where(eq(I.id, cur.id));
      items.kept.push({ externalId: r.ext, title: cur.title });
      continue;
    }
    // an untouched item keeps a due date someone set, unless the file has its own
    const nextValues = { ...values, dueDate: r.due ?? cur.dueDate, status: cur.status === "draft" ? ("not_started" as const) : cur.status };
    const same = (Object.keys(nextValues) as (keyof typeof nextValues)[]).every((k) => canon(cur[k]) === canon(nextValues[k])) && cur.parentId === parentId && cur.position === r.position;
    if (same) {
      items.unchanged++;
      continue;
    }
    if (!cur.dueDate && nextValues.dueDate) dueDatesSet++;
    await tx
      .update(I)
      .set({ ...nextValues, parentId, position: r.position, updatedAt: new Date() })
      .where(eq(I.id, cur.id));
    items.updated++;
  }

  // untouched items from an earlier import that the file no longer has (the old levels): archived, never deleted
  const inFile = new Set(rows.map((r) => r.ext));
  const gone = current.filter((c) => c.externalId && !c.archivedAt && !inFile.has(c.externalId));
  for (const c of gone) {
    if (c.editedAt) {
      items.kept.push({ externalId: c.externalId!, title: c.title });
      continue;
    }
    await tx.update(I).set({ archivedAt: new Date(), updatedAt: new Date() }).where(eq(I.id, c.id));
    items.archived++;
  }

  /* ---- KPIs ---- */
  const M = schema.strategyMetrics;
  const kpis = { added: 0, updated: 0 };
  const cadence = (c: string) => (c.startsWith("week") ? "week" : c.startsWith("quarter") ? "quarter" : c.startsWith("year") || c.startsWith("annual") ? "year" : "month") as "week" | "month" | "quarter" | "year";
  const metricKeys = s.metrics.map((m) => slug(m.name, "_"));
  const existingM = metricKeys.length ? await tx.select().from(M).where(and(eq(M.organizationId, orgId), inArray(M.key, metricKeys))) : [];
  const mByKey = new Map(existingM.map((m) => [m.key, m]));
  for (const [n, m] of s.metrics.entries()) {
    const key = metricKeys[n];
    const values = { name: m.name, notes: m.definition, source: m.source || "manual", period: cadence(m.cadence), baseline: m.baseline ?? null, target: m.target ?? null, ownerId: owner(m.proposed_owner_role), planId: container.id };
    const cur = mByKey.get(key);
    if (!cur) {
      await tx.insert(M).values({ organizationId: orgId, key, ...values, position: n });
      kpis.added++;
    } else if (cur.updatedAt.getTime() === cur.createdAt.getTime() && (Object.keys(values) as (keyof typeof values)[]).some((k) => canon(cur[k]) !== canon(values[k]))) {
      // untouched since it was imported: take the file's values
      await tx.update(M).set(values).where(eq(M.id, cur.id));
      kpis.updated++;
    }
  }

  /* ---- what each role carries ---- */
  const plans = rows.filter((r) => r.kind === "plan");
  return {
    plan: { key: s.plan_key, name: s.name, exists, startOn, endOn },
    counts: { plans: plans.length, tasks: rows.filter((r) => r.kind === "task").length, subtasks: rows.filter((r) => r.kind === "subtask").length, kpis: s.metrics.length },
    items,
    kpis,
    roles: s.roles.map((r) => ({ key: r.key, label: r.label, userId: opts.roles[r.key] ?? null, items: rows.filter((x) => x.role === r.key).length, kpis: s.metrics.filter((m) => m.proposed_owner_role === r.key).length })),
    plans: plans.map((p) => ({ name: p.title, role: p.role ?? "", tasks: rows.filter((r) => r.kind === "task" && r.parent === p.ext).length })),
    dueDatesSet,
    fileHash,
  };
}
