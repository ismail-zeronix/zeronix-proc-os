import { PoView } from "@/app/(app)/accounts/purchase-orders/po-views";
import { requireApp } from "@/lib/auth/session";

export const metadata = { title: "Purchase order · Zeronix Sales" };

export default async function Page({ params, searchParams }: PageProps<"/sales/purchase-orders/[id]">) {
  return <PoView access={await requireApp("sales")} base="/sales" id={Number((await params).id)} searchParams={await searchParams} />;
}
