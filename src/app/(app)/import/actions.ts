"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { schema } from "@/db";
import { assertAccess } from "@/lib/access/guard";
import type { Access } from "@/lib/auth/session";
import { postOpening } from "@/lib/import-center/agreement";
import { columnFields } from "@/lib/import-center/kinds";
import { checkBatch, getBatch, myFields, type Batch } from "@/lib/import-center/load";
import { runImport, type ImportResult } from "@/lib/import-center/run";
import { dropBatch, undoImport } from "@/lib/import-center/undo";
import { withOrg } from "@/lib/org";
import type { Tx } from "@/lib/tx";
import { parseInput, UserError } from "@/lib/user-error";

/** The import centre. Which kinds of list a person may bring in is asked for each batch (lib/import-center/load.ts). */

const id = z.number().int().positive();
const me = () => assertAccess("books.edit", "customers.make", "suppliers.make", "items.make");

/** Changes a file that is not brought in yet. */
async function change(batchId: number, fn: (tx: Tx, b: Batch, access: Access) => Promise<unknown>): Promise<void> {
  const access = await me();
  const n = parseInput(id, batchId);
  await withOrg(access.orgId, async (tx) => {
    const b = await getBatch(tx, access, n, true);
    if (b.status !== "open") throw new UserError("This file was brought in already.");
    await fn(tx, b, access);
  });
  revalidatePath(`/import/${n}`);
}

const B = schema.importBatches;
const R = schema.importRows;

/** Which column of the file is which field; left out = not in the file. */
export async function saveColumns(batchId: number, input: Record<string, number>) {
  await change(batchId, async (tx, b, access) => {
    const may = new Set(columnFields(myFields(access, b.kind)).map((f) => f.key));
    const columns = parseInput(z.record(z.string(), z.number().int().min(0)), input);
    const clean = Object.fromEntries(Object.entries(columns).filter(([k, i]) => may.has(k) && i < b.headers.length));
    await tx.update(B).set({ columns: clean }).where(eq(B.id, b.id));
  });
}

const optionsSchema = z.object({ dates: z.enum(["dmy", "mdy"]).optional(), update: z.boolean().optional() });

export async function saveImportOptions(batchId: number, input: z.input<typeof optionsSchema>) {
  const d = parseInput(optionsSchema, input);
  await change(batchId, (tx, b) => tx.update(B).set({ options: { ...b.options, ...d } }).where(eq(B.id, b.id)));
}

/** Puts one cell right. The file itself stays as it was. */
export async function saveCell(batchId: number, rowId: number, field: string, value: string) {
  const text = parseInput(z.string().trim().max(4000), value);
  await change(batchId, async (tx, b, access) => {
    if (!myFields(access, b.kind).some((f) => f.key === field)) throw new UserError("That column is not here.");
    await tx
      .update(R)
      .set({ edits: sql`${R.edits} || ${JSON.stringify({ [field]: text })}::jsonb` })
      .where(and(eq(R.id, parseInput(id, rowId)), eq(R.batchId, b.id)));
  });
}

/** Leaves a row out, or takes it in again. `rows: "bad"`: every row that still has a problem. */
export async function skipRows(batchId: number, rows: number[] | "bad", skipped: boolean) {
  await change(batchId, async (tx, b, access) => {
    const ids = rows === "bad" ? (await checkBatch(tx, access, b)).rows.filter((r) => r.state === "bad").map((r) => r.id) : parseInput(z.array(id).max(5000), rows);
    if (ids.length)
      await tx
        .update(R)
        .set({ skipped })
        .where(and(eq(R.batchId, b.id), inArray(R.id, ids)));
  });
}

/** Does the whole import and throws it away: what would happen, without doing it. */
export async function testImport(batchId: number): Promise<ImportResult> {
  return runImport(await me(), parseInput(id, batchId), true);
}

export async function doImport(batchId: number): Promise<ImportResult> {
  const r = await runImport(await me(), parseInput(id, batchId), false);
  revalidatePath("/", "layout");
  return r;
}

export async function takeBackImport(batchId: number) {
  await undoImport(await me(), parseInput(id, batchId));
  revalidatePath("/", "layout");
}

export async function throwAwayFile(batchId: number) {
  await dropBatch(await me(), parseInput(id, batchId));
  revalidatePath("/import");
}

/** Books the old trial balance with the open papers: the opening entry. */
export async function postOpeningEntry(accept: boolean) {
  const r = await postOpening(await assertAccess("books.edit"), accept === true);
  revalidatePath("/", "layout");
  return r;
}
