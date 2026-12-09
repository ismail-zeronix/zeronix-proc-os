import { requireApp } from "@/lib/auth/session";
import { NewQuoteView } from "@/app/(app)/sales/quotes/new/new-quote-view";

export const metadata = { title: "New sales order · Zeronix Sales" };

/** A sales order typed directly: its quote is made and confirmed in the same step. */
export default async function Page({ searchParams }: PageProps<"/sales/orders/new">) {
  return <NewQuoteView access={await requireApp("sales")} base="/sales" type="order" searchParams={await searchParams} />;
}
