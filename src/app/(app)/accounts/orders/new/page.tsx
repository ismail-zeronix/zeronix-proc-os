import { requireApp } from "@/lib/auth/session";
import { NewQuoteView } from "@/app/(app)/sales/quotes/new/new-quote-view";

export const metadata = { title: "New sales order · Zeronix Accounts" };

/** A sales order typed directly: its quote is made and confirmed in the same step. */
export default async function Page({ searchParams }: PageProps<"/accounts/orders/new">) {
  return <NewQuoteView access={await requireApp("accounts")} base="/accounts" type="order" searchParams={await searchParams} />;
}
