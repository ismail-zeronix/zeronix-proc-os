import { type NextRequest } from "next/server";
import { and, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { allowed } from "@/lib/access/guard";
import { can, canAny, seesCosts } from "@/lib/auth/session";
import { dealVisible, invoiceVisible, orderVisible, quoteVisible, viewerOf } from "@/lib/auth/visibility";
import { pickContacts, salesSide } from "@/lib/contacts/data";

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * Search for the contact picker (`kind=customer` or `supplier`) and for the bar at the top (`kind=all`: customers, people, deals, quotes,
 * orders, invoices, suppliers, purchase orders, bills and items). Only finds what the person's role covers and, for someone who sees only
 * their own records, only those (lib/auth/visibility.ts).
 */
export async function GET(req: NextRequest) {
  const access = await allowed("customers.see", "leads.see", "quotes.see", "orders.see", "invoices.see", "suppliers.see", "purchaseOrders.see", "bills.see", "items.see");
  if (!access) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const v = viewerOf(access);
  const people = canAny(access, "customers.see", "leads.see", "quotes.see");
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  const kind = req.nextUrl.searchParams.get("kind") ?? "customer";
  const nothing = { companies: [], contacts: [], deals: [], quotes: [], orders: [], invoices: [], suppliers: [], purchaseOrders: [], bills: [], items: [] };
  const may = { sales: people, suppliers: can(access, "suppliers.see") };
  // the picker also opens on an empty box: the first few of them
  if (kind === "customer" || kind === "supplier") return Response.json({ ...nothing, companies: await pickContacts(v, may, kind, q) });
  if (q.length < 2) return Response.json(nothing);

  const prices = can(access, "prices.see");
  const none = Promise.resolve([]);
  const [companies, contacts, deals, quotes, orders, invoices, suppliers, purchaseOrders, bills, items] = await Promise.all([
    people ? pickContacts(v, may, "customer", q, 5) : none,
    !people ? none : db
      .select({ id: schema.contactPeople.id, name: schema.contactPeople.name, email: schema.contactPeople.email, companyId: schema.contactPeople.companyId, companyName: schema.contacts.name })
      .from(schema.contactPeople)
      .innerJoin(schema.contacts, eq(schema.contacts.id, schema.contactPeople.companyId))
      .where(
        and(
          or(ilike(schema.contactPeople.name, like(q)), ilike(schema.contactPeople.email, like(q)), ilike(schema.contactPeople.phone, like(q))),
          salesSide(v, may, sql`${schema.contacts.id}`),
        ),
      )
      .limit(5),
    !can(access, "leads.see") ? none : db
      .select({ id: schema.deals.id, title: schema.deals.title, stage: schema.deals.stage, companyName: schema.contacts.name })
      .from(schema.deals)
      .innerJoin(schema.contacts, eq(schema.contacts.id, schema.deals.companyId))
      .where(and(or(ilike(schema.deals.title, like(q)), ilike(schema.contacts.name, like(q))), dealVisible(v, schema.deals.id)))
      .limit(5),
    !can(access, "quotes.see") ? none : db
      .select({ id: schema.quotes.id, number: schema.quotes.number, status: schema.quotes.status, total: schema.quotes.total, companyName: schema.contacts.name })
      .from(schema.quotes)
      .innerJoin(schema.contacts, eq(schema.contacts.id, schema.quotes.companyId))
      .where(and(or(ilike(schema.quotes.number, like(q)), ilike(schema.contacts.name, like(q))), quoteVisible(v, { dealId: schema.quotes.dealId, ownerId: schema.quotes.ownerId, createdBy: schema.quotes.createdBy })))
      .orderBy(desc(schema.quotes.createdAt))
      .limit(5),
    !can(access, "orders.see") ? none : db
      .select({ id: schema.salesOrders.id, number: schema.salesOrders.number, status: schema.salesOrders.status, total: schema.salesOrders.total, companyName: schema.contacts.name })
      .from(schema.salesOrders)
      .innerJoin(schema.contacts, eq(schema.contacts.id, schema.salesOrders.companyId))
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
      .select({ id: schema.contacts.id, name: schema.contacts.name })
      .from(schema.contactSuppliers)
      .innerJoin(schema.contacts, eq(schema.contacts.id, schema.contactSuppliers.contactId))
      .where(ilike(schema.contacts.name, like(q)))
      .orderBy(schema.contacts.name)
      .limit(5),
    !can(access, "purchaseOrders.see") ? none : db
      .select({ id: schema.purchaseOrders.id, number: schema.purchaseOrders.number, payee: schema.contacts.name, total: schema.purchaseOrders.total })
      .from(schema.purchaseOrders)
      .innerJoin(schema.contacts, eq(schema.contacts.id, schema.purchaseOrders.supplierId))
      .where(or(ilike(schema.purchaseOrders.number, like(q)), ilike(schema.purchaseOrders.supplierRef, like(q)), ilike(schema.contacts.name, like(q))))
      .orderBy(desc(schema.purchaseOrders.id))
      .limit(5),
    !can(access, "bills.see") ? none : db
      .select({ id: schema.bills.id, number: schema.bills.number, payee: sql<string>`coalesce(${schema.contacts.name}, ${schema.bills.paidTo})`, total: schema.bills.total })
      .from(schema.bills)
      .leftJoin(schema.contacts, eq(schema.contacts.id, schema.bills.supplierId))
      .where(and(ne(schema.bills.kind, "expense"), or(ilike(schema.bills.number, like(q)), ilike(schema.bills.supplierRef, like(q)), ilike(schema.contacts.name, like(q)))))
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
    purchaseOrders: purchaseOrders.map((x) => ({ ...x, total: seesCosts(access) ? x.total : null })),
    bills,
    items,
  });
}
