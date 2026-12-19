import { eq } from "drizzle-orm";
import { MoneyForm } from "@/components/money-form";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/access/guard";
import { bankAccountOptions } from "@/lib/ledger/data";
import { currentOrgId } from "@/lib/org";
import { readFromBank } from "@/lib/from-bank";
import { param } from "@/lib/list-params";

export const metadata = { title: "New receipt" };

/** Money received from a customer, across any of their open invoices. `?company=` starts with that customer, `?invoice=` ticks one. */
export default async function NewReceiptPage({ searchParams }: PageProps<"/payments-in/new">) {
  await requirePage("receipts.make");
  const sp = await searchParams;
  const companyId = Number(param(sp.company)) || 0;
  const [company] = companyId ? await db.select({ id: schema.contacts.id, name: schema.contacts.name }).from(schema.contacts).where(eq(schema.contacts.id, companyId)) : [];
  const accounts = await bankAccountOptions(await currentOrgId());
  return <MoneyForm party="customer" accounts={accounts} initial={company ?? null} preselect={Number(param(sp.invoice)) || undefined} bank={readFromBank(sp)} />;
}
