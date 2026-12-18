import { type NextRequest } from "next/server";
import { and, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { allowed } from "@/lib/access/guard";
import { can, canAny } from "@/lib/auth/session";
import { companyVisible, dealVisible, invoiceVisible, orderVisible, quoteVisible, viewerOf } from "@/lib/auth/visibility";
import { searchCompanies } from "@/lib/sales-data";

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * Search for the company picker (`kind=company`) and for the bar at the top (`kind=all`: customers, people, deals, quotes,
 * orders, invoices, suppliers, bills and items). Only finds what the person's role covers and, for someone who sees only
 * their own records, only those (lib/auth/visibility.ts).
 */
export async function GET(req: NextRequest) {
  const access = await allowed("customers.see", "leads.see", "quotes.see", "orders.see", "invoices.see", "suppliers.see", "bills.see", "items.see");
  if (!access) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const v = viewerOf(access);
  const people = canAny(access, "customers.see", "leads.see", "quotes.see");
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  const kind = req.nextUrl.searchParams.get("kind") ?? "company";
  const nothing = { companies: [], contacts: [], deals: [], quotes: [], orders: [], invoices: [], suppliers: [], bills: [], items: [] };
  if (q.length < 2) return Response.json(nothing);

  if (kind === "company") return Response.json({ ...nothing, companies: people ? await searchCompanies(v, q, 8) : [] });

  const prices = can(access, "prices.see");
  const none = Promise.resolve([]);
  const [companies, contacts, deals, quotes, orders, invoices, suppliers, bills, items] = await Promise.all([
    people ? searchCompanies(v, q, 5) : none,
    !people ? none : db
      .select({ id: schema.contacts.id, name: schema.contacts.name, email: schema.contacts.email, companyId: schema.contacts.companyId, companyName: schema.companies.name })
      .from(schema.contacts)
      .innerJoin(schema.companies, eq(schema.companies.id, schema.contacts.companyId))
      .where(
        and(
          or(ilike(schema.contacts.name, like(q)), ilike(schema.contacts.email, like(q)), ilike(schema.contacts.phone, like(q))),
          companyVisible(v, schema.companies.id),
        ),
      )
      .limit(5),
    !can(access, "leads.see") ? none : db
      .select({ id: schema.deals.id, title: schema.deals.title, stage: schema.deals.stage, companyName: schema.companies.name })
      .from(schema.deals)
      .innerJoin(schema.companies, eq(schema.companies.id, schema.deals.companyId))
      .where(and(or(ilike(schema.deals.title, like(q)), ilike(schema.companies.name, like(q))), dealVisible(v, schema.deals.id)))
      .limit(5),
    !can(access, "quotes.see") ? none : db
      .select({ id: schema.quotes.id, number: schema.quotes.number, status: schema.quotes.status, total: schema.quotes.total, companyName: schema.companies.name })
      .from(schema.quotes)
      .innerJoin(schema.companies, eq(schema.companies.id, schema.quotes.companyId))
      .where(and(or(ilike(schema.quotes.number, like(q)), ilike(schema.companies.name, like(q))), quoteVisible(v, { dealId: schema.quotes.dealId, ownerId: schema.quotes.ownerId, createdBy: schema.quotes.createdBy })))
      .orderBy(desc(schema.quotes.createdAt))
      .limit(5),
    !can(access, "orders.see") ? none : db
      .select({ id: schema.salesOrders.id, number: schema.salesOrders.number, status: schema.salesOrders.status, total: schema.salesOrders.total, companyName: schema.companies.name })
      .from(schema.salesOrders)
      .innerJoin(schema.companies, eq(schema.companies.id, schema.salesOrders.companyId))
      .where(
        and(
          or(ilike(schema.salesOrders.number, like(q)), ilike(schema.salesOrders.customerRef, like(q)), ilike(schema.salesOrders.dnNumber, like(q))),
          orderVisible(v, { dealId: schema.salesOrders.dealId, quoteId: schema.salesOrders.quoteId }),
        ),
      )
      .orderBy(desc(schema.salesOrders.createdAt))
      .limit(5),
    !can(access, "invoices.see") ? none : db
      .select({ id: schema.invoices.id, number: schema.invoices.number, status: schema.invoices.status, total: schema.invoices.total, companyName: schema.invoices.customerName })
      .from(schema.invoices)
      .where(
        and(
          or(ilike(schema.invoices.number, like(q)), ilike(schema.invoices.customerRef, like(q)), ilike(schema.invoices.customerName, like(q))),
          invoiceVisible(v, schema.invoices.id),
        ),
      )
      .orderBy(desc(schema.invoices.createdAt))
      .limit(5),
    !can(access, "suppliers.see") ? none : db
      .select({ id: schema.suppliers.id, name: schema.suppliers.name })
      .from(schema.suppliers)
      .where(ilike(schema.suppliers.name, like(q)))
      .orderBy(schema.suppliers.name)
      .limit(5),
    !can(access, "bills.see") ? none : db
      .select({ id: schema.bills.id, number: schema.bills.number, payee: sql<string>`coalesce(${schema.suppliers.name}, ${schema.bills.paidTo})`, total: schema.bills.total })
      .from(schema.bills)
      .leftJoin(schema.suppliers, eq(schema.suppliers.id, schema.bills.supplierId))
      .where(and(ne(schema.bills.kind, "expense"), or(ilike(schema.bills.number, like(q)), ilike(schema.bills.supplierRef, like(q)), ilike(schema.suppliers.name, like(q)))))
      .orderBy(desc(schema.bills.createdAt))
      .limit(5),
    !can(access, "items.see") ? none : db
      .select({ id: schema.items.id, sku: schema.items.sku, name: schema.items.name })
      .from(schema.items)
      .where(and(eq(schema.items.isActive, true), or(ilike(schema.items.name, like(q)), ilike(schema.items.sku, like(q)), ilike(schema.items.partNumber, like(q)))))
      .orderBy(schema.items.name)
      .limit(5),
  ]);
  return Response.json({
    companies,
    contacts,
    deals,
    quotes: quotes.map((x) => ({ ...x, total: prices ? x.total : null })),
    orders: orders.map((x) => ({ ...x, total: prices ? x.total : null })),
    invoices,
    suppliers,
    bills,
    items,
  });
}
