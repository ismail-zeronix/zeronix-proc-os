import { type NextRequest } from "next/server";
import { and, asc, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { loadAccess } from "@/lib/auth/session";
import { currentViewer, dealVisible } from "@/lib/auth/visibility";
import type { DealHit } from "@/components/deal-picker";

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * The deal box on a new invoice: deals (`kind=product`) or projects (`kind=project`) found by company, deal title,
 * contact or ZPJ number, open ones first. With `company=` only that customer's, and an empty search lists them all.
 */
export async function GET(req: NextRequest) {
  const access = await loadAccess();
  if (!access?.finance) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const v = await currentViewer(true);
  const p = req.nextUrl.searchParams;
  const q = (p.get("q") ?? "").trim();
  const kind = p.get("kind") === "project" ? "project" : "product";
  const companyId = Number(p.get("company")) || 0;
  if (!companyId && q.length < 2) return Response.json({ deals: [] });
  const d = schema.deals;
  const contact = alias(schema.contacts, "c");
  const project = alias(schema.projects, "p");
  const found = q
    ? or(ilike(d.title, like(q)), ilike(schema.companies.name, like(q)), ilike(contact.name, like(q)), ilike(project.number, like(q)), /^\d+$/.test(q) ? eq(d.id, Number(q)) : undefined)
    : undefined;
  const deals: DealHit[] = await db
    .select({
      id: d.id,
      title: d.title,
      stage: d.stage,
      kind: d.kind,
      companyId: d.companyId,
      companyName: schema.companies.name,
      contactName: sql<string>`coalesce(${contact.name}, '')`,
      projectNumber: project.number,
      valueAed: d.valueAed,
    })
    .from(d)
    .innerJoin(schema.companies, eq(schema.companies.id, d.companyId))
    .leftJoin(contact, eq(contact.id, d.contactId))
    .leftJoin(project, eq(project.dealId, d.id))
    .where(and(eq(d.kind, kind), ne(d.stage, "lost"), companyId ? eq(d.companyId, companyId) : undefined, found, dealVisible(v, d.id)))
    .orderBy(sql`${d.stage} = 'won'`, desc(d.stageChangedAt), asc(d.id))
    .limit(12);
  return Response.json({ deals });
}
