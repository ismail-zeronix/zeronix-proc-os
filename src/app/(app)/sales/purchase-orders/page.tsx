import { PoList } from "@/app/(app)/accounts/purchase-orders/po-views";
import { requireApp } from "@/lib/auth/session";

export const metadata = { title: "Purchase orders · Zeronix Sales" };

/** Purchase orders to suppliers: open, received (billed) and cancelled. */
export default async function Page({ searchParams }: PageProps<"/sales/purchase-orders">) {
  return <PoList access={await requireApp("sales")} base="/sales" searchParams={await searchParams} />;
}
