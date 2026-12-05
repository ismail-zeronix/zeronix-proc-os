"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { assertFinance } from "@/lib/auth/session";
import { money } from "@/lib/quotation";
import { ensureProject } from "@/lib/projects-data";
import { parseInput, UserError } from "@/lib/user-error";

const projectSchema = z.object({
  companyId: z.number().int().positive("Pick the customer"),
  title: z.string().trim().min(3, "Name the project").max(160),
  typeKey: z.string().trim().min(1, "Pick the project type"),
  valueAed: z.number().min(0).max(1e10).nullable().optional(),
});
export type NewProjectInput = z.input<typeof projectSchema>;

/**
 * A small job opened from Accounts: the same CRM deal (kind "project", Won: the work is agreed) and ZPJ project the
 * Projects app makes, without a BOQ. Its bills, expenses and invoices then add up in Accounts › Projects.
 */
export async function createProjectFromAccounts(input: NewProjectInput) {
  const me = await assertFinance();
  const d = parseInput(projectSchema, input);
  const [company] = await db.select({ id: schema.companies.id, name: schema.companies.name }).from(schema.companies).where(eq(schema.companies.id, d.companyId));
  if (!company) throw new UserError("That customer no longer exists.");
  const r = await db.transaction(async (tx) => {
    const now = new Date();
    const [deal] = await tx
      .insert(schema.deals)
      .values({ title: d.title, companyId: company.id, stage: "won", kind: "project", source: "Accounts", valueAed: d.valueAed ?? null, ownerId: me.id, stageChangedAt: now, closedAt: now })
      .returning({ id: schema.deals.id });
    await tx.insert(schema.dealAssignees).values({ dealId: deal.id, userId: me.id, position: 0 });
    const project = await ensureProject(tx, deal.id, d.typeKey, me.id, me.id);
    await tx.update(schema.companies).set({ isCustomer: true }).where(eq(schema.companies.id, company.id));
    await tx.insert(schema.activities).values({ type: "created", body: `Project ${project.number} opened in Accounts as agreed work${d.valueAed ? ` (${money(d.valueAed)} before VAT)` : ""}.`, dealId: deal.id, companyId: company.id, userId: me.id });
    await audit(tx, { userId: me.id, action: "project.create", entity: "deal", entityId: deal.id, summary: `Project ${project.number} ${d.title} for ${company.name}`, after: d });
    return { dealId: deal.id, number: project.number };
  });
  revalidatePath("/accounts/projects");
  revalidatePath("/projects", "layout");
  revalidatePath("/crm", "layout");
  return r;
}
