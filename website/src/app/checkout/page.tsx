import type { Metadata } from "next";
import { CheckoutForm } from "@/components/store/checkout-form";
import { getSettings } from "@/lib/api";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false }, alternates: { canonical: "/checkout" } };

export default async function CheckoutPage() {
  const { brand } = await getSettings();
  return (
    <section className="container-site grid gap-4 py-5 sm:py-6">
      <h1 className="text-h1">Checkout</h1>
      <CheckoutForm whatsapp={brand.whatsapp} />
    </section>
  );
}
