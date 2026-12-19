import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { schema } from "@/db";
import { can, seesCosts, type Access } from "@/lib/auth/session";
import { itemsHave } from "@/lib/items";
import { ledgerStart } from "@/lib/ledger/documents";
import { ensureLedger } from "@/lib/ledger/setup";
import { orgBook, withOrg } from "@/lib/org";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { checkRows, missingFields, type CheckContext, type CheckedRow, type OutOf, type RowIn } from "./check";
import type { ReadFile } from "./file";
import { columnFields, fieldsOf, IMPORT_KINDS, KINDS, type ImportField, type ImportKind } from "./kinds";
import { cellText, dateOrder, guessColumns } from "./read";

const B = schema.importBatches;
const R = schema.importRows;
export type Batch = Omit<typeof B.$inferSelect, "kind"> & { kind: ImportKind };

/** May this person bring in this kind of list? A salesperson who sees only their own customers may not bring in everybody's. */
export function mayImport(access: Access, kind: ImportKind): boolean {
  const k = KINDS[kind];
  return can(access, k.right) && access.seesAll && (!k.feature || access.features.has(k.feature));
}
export const importKinds = (access: Access): ImportKind[] => IMPORT_KINDS.filter((k) => mayImport(access, k));

export function myFields(access: Access, kind: ImportKind): ImportField[] {
  const have = itemsHave(access.features);
  return fieldsOf(kind, { prices: can(access, "prices.see"), costs: seesCosts(access), ...have });
}

/** The batch, when this person may work on its kind. */
export async function getBatch(tx: Tx, access: Access, id: number, lock = false): Promise<Batch> {
  const q = tx
    .select()
    .from(B)
    .where(and(eq(B.id, id), eq(B.organizationId, access.orgId)));
  const [b] = await (lock ? q.for("update") : q);
  if (!b || !mayImport(access, b.kind as ImportKind)) throw new UserError("That import is not here any more.");
  return b as Batch;
}

/** A new file takes the place of the one of its kind that was not finished. */
export async function createBatch(access: Access, kind: ImportKind, fileName: string, list: ReadFile): Promise<number> {
  const fields = myFields(access, kind);
  return withOrg(access.orgId, async (tx) => {
    await tx.delete(B).where(and(eq(B.organizationId, access.orgId), eq(B.kind, kind), eq(B.status, "open")));
    // the same headings as before: matched the way they were matched then
    const before = await tx
      .select({ headers: B.headers, columns: B.columns })
      .from(B)
      .where(and(eq(B.organizationId, access.orgId), eq(B.kind, kind)))
      .orderBy(desc(B.id))
      .limit(10);
    const same = before.find((b) => JSON.stringify(b.headers) === JSON.stringify(list.headers));
    const may = new Set(columnFields(fields).map((f) => f.key));
    const columns = same ? Object.fromEntries(Object.entries(same.columns).filter(([k]) => may.has(k))) : guessColumns(list.headers, fields);
    const dated = fields.filter((f) => f.type === "date" && columns[f.key] !== undefined).flatMap((f) => list.rows.map((r) => r.cells[columns[f.key]]));
    const [b] = await tx
      .insert(B)
      .values({ kind, fileName: fileName.slice(0, 200), sheet: list.sheet.slice(0, 100), headers: list.headers, columns, options: { dates: dateOrder(dated) }, createdBy: access.user.id })
      .returning({ id: B.id });
    for (let i = 0; i < list.rows.length; i += 500) await tx.insert(R).values(list.rows.slice(i, i + 500).map((r) => ({ batchId: b.id, rowNo: r.no, cells: r.cells })));
    return b.id;
  });
}

async function batchRows(tx: Tx, b: Batch, fields: readonly ImportField[]): Promise<RowIn[]> {
  const rows = await tx
    .select({ id: R.id, no: R.rowNo, cells: R.cells, edits: R.edits, skipped: R.skipped })
    .from(R)
    .where(eq(R.batchId, b.id))
    .orderBy(asc(R.rowNo), asc(R.id));
  return rows.map((r) => ({
    id: r.id,
    no: r.no,
    skipped: r.skipped,
    values: Object.fromEntries(fields.map((f) => [f.key, r.edits[f.key] ?? (b.columns[f.key] !== undefined ? cellText(r.cells[b.columns[f.key]]) : "")])),
  }));
}

/** What the company has, read once for all rows of a kind. */
async function checkContext(tx: Tx, access: Access, b: Pick<Batch, "kind" | "options">, fields: readonly ImportField[]): Promise<CheckContext> {
  const { orgId } = access;
  const ctx: CheckContext = {
    book: await orgBook(orgId),
    start: await ledgerStart(tx, orgId),
    dates: b.options.dates ?? "dmy",
    update: !!b.options.update && can(access, "items.edit"),
    contacts: [],
    items: [],
    categories: [],
    people: [],
    invoices: [],
    bills: [],
    accounts: [],
    saved: {},
    fields,
  };
  if (b.kind === "customers" || b.kind === "suppliers" || b.kind === "receivables" || b.kind === "payables") {
    const terms =
      b.kind === "payables" || b.kind === "suppliers"
        ? sql`(SELECT terms_days FROM contact_suppliers s WHERE s.contact_id = c.id)`
        : sql`(SELECT terms_days FROM contact_customers s WHERE s.contact_id = c.id)`;
    const r = await tx.execute<CheckContext["contacts"][number] & Record<string, unknown>>(sql`
      SELECT c.id, c.name, c.name_norm AS norm, c.tax_number AS "taxNumber", c.phone, ${terms} AS terms,
        EXISTS (SELECT 1 FROM contact_customers r WHERE r.contact_id = c.id) AS "isCustomer",
        EXISTS (SELECT 1 FROM contact_suppliers r WHERE r.contact_id = c.id) AS "isSupplier"
      FROM contacts c ORDER BY c.id DESC`);
    ctx.contacts = r.rows;
  }
  if (b.kind === "customers") {
    const U = schema.users;
    ctx.people = await tx
      .select({ id: U.id, name: U.name, email: U.email })
      .from(U)
      .where(and(eq(U.organizationId, orgId), eq(U.isActive, true)));
  }
  if (b.kind === "receivables") ctx.invoices = (await tx.select({ n: schema.invoices.number }).from(schema.invoices)).map((x) => x.n);
  if (b.kind === "payables") {
    const r = await tx.execute<{ k: string }>(sql`SELECT supplier_id || '|' || supplier_ref AS k FROM bills WHERE supplier_ref <> '' AND status <> 'void' AND supplier_id IS NOT NULL`);
    ctx.bills = r.rows.map((x) => x.k);
  }
  if (b.kind === "items" || b.kind === "stock") {
    const I = schema.items;
    ctx.items = await tx
      .select({ id: I.id, sku: I.sku, name: I.name, part: I.partNorm, kind: I.kind, trackStock: I.trackStock, trackSerials: I.trackSerials, codes: sql<string[]>`array_remove(ARRAY[${I.barcode}] || ARRAY(SELECT u->>'barcode' FROM jsonb_array_elements(${I.units}) u), '')`, moved: sql<boolean>`EXISTS (SELECT 1 FROM stock_moves m WHERE m.item_id = ${I.id})` })
      .from(I)
      .where(eq(I.organizationId, orgId))
      .orderBy(desc(I.id));
    ctx.categories = (await tx.select({ n: schema.itemCategories.name }).from(schema.itemCategories).where(eq(schema.itemCategories.organizationId, orgId))).map((c) => c.n);
  }
  if (b.kind === "trial_balance") {
    await ensureLedger(tx, orgId);
    const A = schema.ledgerAccounts;
    ctx.accounts = await tx
      .select({ id: A.id, code: A.code, name: A.name, systemKey: A.systemKey })
      .from(A)
      .where(and(eq(A.organizationId, orgId), eq(A.isGroup, false), eq(A.isActive, true)))
      .orderBy(asc(A.code));
    const [s] = await tx.select({ map: schema.accountingSettings.openingMap }).from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId));
    ctx.saved = s?.map ?? {};
  }
  return ctx;
}

export interface CheckedBatch<K extends ImportKind = ImportKind> {
  batch: Batch;
  fields: ImportField[];
  /** Required fields with no column: no row is checked until they are chosen. */
  missing: string[];
  rows: CheckedRow<OutOf[K]>[];
  ctx: CheckContext;
}

export async function checkBatch(tx: Tx, access: Access, batch: Batch): Promise<CheckedBatch> {
  const fields = myFields(access, batch.kind);
  const missing = missingFields(batch.kind, batch.columns, fields);
  const ctx = await checkContext(tx, access, batch, fields);
  return { batch, fields, missing, ctx, rows: missing.length ? [] : checkRows(batch.kind, await batchRows(tx, batch, fields), ctx) };
}

export interface DoneImport {
  id: number;
  fileName: string;
  at: Date;
  by: string;
  result: Record<string, number>;
}
export interface KindState {
  kind: ImportKind;
  open: { id: number; fileName: string } | null;
  done: DoneImport[];
}

/** The unfinished file and the finished imports of each kind this person may bring in. */
export async function importState(tx: Tx, access: Access): Promise<KindState[]> {
  const kinds = importKinds(access);
  if (!kinds.length) return [];
  const list = await tx
    .select({ id: B.id, kind: B.kind, fileName: B.fileName, status: B.status, at: B.doneAt, by: schema.users.name, result: B.result })
    .from(B)
    .leftJoin(schema.users, eq(schema.users.id, B.doneBy))
    .where(and(eq(B.organizationId, access.orgId), inArray(B.kind, kinds), inArray(B.status, ["open", "done"])))
    .orderBy(desc(B.id));
  return kinds.map((kind) => {
    const mine = list.filter((b) => b.kind === kind);
    const open = mine.find((b) => b.status === "open");
    return {
      kind,
      open: open ? { id: open.id, fileName: open.fileName } : null,
      done: mine.filter((b) => b.status === "done").map((b) => ({ id: b.id, fileName: b.fileName, at: b.at ?? new Date(0), by: b.by ?? "", result: b.result ?? {} })),
    };
  });
}
