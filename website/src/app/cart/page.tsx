import type { Metadata } from "next";
import { CartView } from "@/components/store/cart-view";
import { RecoverCart } from "@/components/store/recover-cart";
import { getSettings } from "@/lib/api";

export const metadata: Metadata = { title: "Cart", robots: { index: false, follow: false }, alternates: { canonical: "/cart" } };

export default async function CartPage() {
  const { brand } = await getSettings();
  return (
    <section className="container-site grid gap-4 py-5 sm:py-6">
      <h1 className="text-h1">Your cart</h1>
      <RecoverCart />
      <CartView whatsapp={brand.whatsapp} />
    </section>
  );
}
