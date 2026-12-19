import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { allowed } from "@/lib/access/guard";
import { audit } from "@/lib/audit";
import { assertWritable } from "@/lib/auth/session";
import { money } from "@/lib/money";
import { companyBook, currentOrgId, setTxOrg } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import { previewStatement } from "@/lib/statement-data";
import { UserError } from "@/lib/user-error";
import { toAmount } from "@/lib/validation";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

const column = z.number().int().min(0).max(200).optional();
const askSchema = z.object({
  account: z.number().int().positive(),
  sheet: z.string().max(200).optional(),
  columns: z.object({ date: column, description: column, reference: column, out: column, in: column, amount: column, side: column, balance: column }).optional(),
  opening: z.number().min(-1e11).max(1e11).transform(toAmount).optional(),
  save: z.boolean().default(false),
});

/**
 * A bank statement (multipart: `file`, and `ask` as JSON). Answers with what was read; with `save` it is kept and its id
 * comes back. A route and not an action, because a file can be larger than a server action takes.
 */
export async function POST(req: NextRequest) {
  const access = await allowed("bank.make");
  if (!access) return fail("Please sign in again.", 401);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return fail("Choose a file.", 400);
  let said: unknown;
  try {
    said = JSON.parse(String(form?.get("ask") ?? ""));
  } catch {
    said = null;
  }
  const ask = askSchema.safeParse(said);
  if (!ask.success) return fail("The file did not arrive. Try again.", 400);
  const { account, save, ...d } = ask.data;
  try {
    const orgId = await currentOrgId();
    const book = await companyBook();
    if (save) await assertWritable(access);
    const r = await db.transaction(async (tx) => {
      await setTxOrg(tx, orgId);
      // two uploads at once for the same account wait for each other
      if (save) await tx.select({ id: schema.bankAccounts.id }).from(schema.bankAccounts).where(eq(schema.bankAccounts.id, account)).for("update");
      const read = await previewStatement(tx, account, file, d, (n) => money(n, book));
      if (!save || "sheets" in read) return read;
      if (read.missing || read.stop) throw new UserError(read.missing ?? read.stop ?? "");
      const days = read.lines.map((l) => l.date).sort();
      const [s] = await tx
        .insert(schema.bankStatements)
        .values({ bankAccountId: account, fileName: file.name.slice(0, 200), fromOn: days[0], toOn: days.at(-1)!, opening: read.opening, closing: read.closing, createdBy: access.user.id })
        .returning({ id: schema.bankStatements.id });
      const rows = read.lines.map((l, i) => ({ statementId: s.id, position: i + 1, bookedOn: l.date, description: l.description, reference: l.reference, amount: l.amount }));
      for (let i = 0; i < rows.length; i += 500) await tx.insert(schema.bankStatementLines).values(rows.slice(i, i + 500));
      await audit(tx, { userId: access.user.id, action: "bank_statement.add", entity: "bank_statement", entityId: s.id, summary: `Bank statement ${longDay(days[0])} to ${longDay(days.at(-1)!)} added: ${rows.length} lines, ends at ${money(read.closing, book)}`, after: { fileName: file.name, opening: read.opening, closing: read.closing } });
      return { id: s.id };
    });
    // enough to see that it was read right
    return NextResponse.json("lines" in r ? { ...r, count: r.lines.length, from: r.lines[0]?.date, to: r.lines.at(-1)?.date, lines: r.lines.slice(0, 6) } : r);
  } catch (e) {
    if (e instanceof UserError) return fail(e.message, 400);
    throw e;
  }
}
