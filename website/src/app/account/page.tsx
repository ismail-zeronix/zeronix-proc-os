import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountView } from "@/components/store/account-view";
import { getSettings } from "@/lib/api";

export const metadata: Metadata = { title: "My account", robots: { index: false, follow: false }, alternates: { canonical: "/account" } };

export default async function AccountPage() {
  const { brand } = await getSettings();
  return (
    <section className="container-site py-4 sm:py-8">
      <Suspense>
        <AccountView whatsapp={brand.whatsapp} />
      </Suspense>
    </section>
  );
}
