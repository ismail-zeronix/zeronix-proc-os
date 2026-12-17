import { NewPoView } from "@/app/(app)/accounts/purchase-orders/po-views";
import { requireApp } from "@/lib/auth/session";

export const metadata = { title: "New purchase order · Zeronix Sales" };

/** A purchase order to a supplier. `?order=` buys for a sales order, `?supplier=` picks who, `?draft=` opens a draft. */
export default async function Page({ searchParams }: PageProps<"/sales/purchase-orders/new">) {
  return <NewPoView access={await requireApp("sales")} base="/sales" searchParams={await searchParams} />;
}
