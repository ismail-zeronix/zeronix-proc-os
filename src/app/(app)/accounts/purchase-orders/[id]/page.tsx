import { PoView } from "@/app/(app)/accounts/purchase-orders/po-views";
import { requireApp } from "@/lib/auth/session";

export const metadata = { title: "Purchase order · Zeronix Accounts" };

export default async function Page({ params, searchParams }: PageProps<"/accounts/purchase-orders/[id]">) {
  return <PoView access={await requireApp("accounts")} base="/accounts" id={Number((await params).id)} searchParams={await searchParams} />;
}
