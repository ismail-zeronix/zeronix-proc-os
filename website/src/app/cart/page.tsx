import type { Metadata } from "next";
import { CartView } from "@/components/store/cart-view";
import { RecoverCart } from "@/components/store/recover-cart";

export const metadata: Metadata = { title: "Cart", robots: { index: false, follow: false }, alternates: { canonical: "/cart" } };

export default function CartPage() {
  return (
    <section className="container-site grid gap-4 py-5 sm:py-6">
      <h1 className="text-h1">Your cart</h1>
      <RecoverCart />
      <CartView />
    </section>
  );
}
