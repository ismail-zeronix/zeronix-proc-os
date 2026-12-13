import type { Metadata } from "next";
import { RequestDone } from "@/components/store/request-done";
import { getSettings } from "@/lib/api";

export const metadata: Metadata = { title: "Order request received", robots: { index: false, follow: false }, alternates: { canonical: "/checkout/request-done" } };

export default async function RequestDonePage() {
  const { brand } = await getSettings();
  return (
    <section className="container-site py-8 sm:py-10">
      <RequestDone whatsapp={brand.whatsapp} />
    </section>
  );
}
