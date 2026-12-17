import { PoList } from "@/app/(app)/accounts/purchase-orders/po-views";
import { requireApp } from "@/lib/auth/session";

export const metadata = { title: "Purchase orders · Zeronix Accounts" };

/** Purchase orders to suppliers: open, received (billed) and cancelled. */
export default async function Page({ searchParams }: PageProps<"/accounts/purchase-orders">) {
  return <PoList access={await requireApp("accounts")} base="/accounts" searchParams={await searchParams} />;
}
