import { MoneyForm } from "@/components/money-form";
import { requirePage } from "@/lib/access/guard";
import { bankAccountOptions } from "@/lib/ledger/data";
import { currentOrgId } from "@/lib/org";
import { pickedContact } from "@/lib/contacts/data";
import { readFromBank } from "@/lib/from-bank";
import { param } from "@/lib/list-params";

export const metadata = { title: "New voucher" };

/** Money paid to a supplier, across any of their unpaid bills. `?supplier=` starts with that supplier, `?bill=` ticks one. */
export default async function NewVoucherPage({ searchParams }: PageProps<"/payments-out/new">) {
  await requirePage("payouts.make");
  const sp = await searchParams;
  const [picked, accounts] = await Promise.all([pickedContact(Number(param(sp.supplier))), currentOrgId().then(bankAccountOptions)]);
  return <MoneyForm party="supplier" accounts={accounts} initial={picked} preselect={Number(param(sp.bill)) || undefined} bank={readFromBank(sp)} />;
}
