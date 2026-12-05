import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { PickedDeal } from "@/components/deal-picker";
import type { InvoiceLineRules } from "@/components/invoice-form";

/** A deal as the invoice form shows it (title, customer, ZPJ number for a project). */
export async function invoiceDealOf(dealId: number | null | undefined): Promise<PickedDeal | null> {
  if (!dealId) return null;
  const [d] = await db
    .select({ id: schema.deals.id, title: schema.deals.title, kind: schema.deals.kind, companyId: schema.deals.companyId, companyName: schema.companies.name, projectNumber: schema.projects.number })
    .from(schema.deals)
    .innerJoin(schema.companies, eq(schema.companies.id, schema.deals.companyId))
    .leftJoin(schema.projects, eq(schema.projects.dealId, schema.deals.id))
    .where(eq(schema.deals.id, dealId));
  return d ?? null;
}

/** Inventory › Settings as the invoice form needs it: lines from Items only, and "+ New item" only when selling short is allowed. */
export async function invoiceLineRules(orgId: number): Promise<InvoiceLineRules> {
  const [s] = await db.select({ itemsOnly: schema.accountingSettings.invoiceItemsOnly, negativeStock: schema.accountingSettings.negativeStock }).from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId));
  return { itemsOnly: !!s?.itemsOnly, allowNew: (s?.negativeStock ?? "allow") === "allow" };
}
