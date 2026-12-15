import type { Metadata } from "next";
import Link from "next/link";
import { ReviewForm } from "@/components/store/review-form";
import { getReviewForm } from "@/lib/api";

export const metadata: Metadata = {
  title: "Review your order",
  robots: { index: false, follow: false },
};

/**
 * The page behind the review link we email after delivery (or send from Website › Orders): only the buyer has it, so
 * every review is from a buyer. Each product gets stars, words and up to 5 photos; delivery and service get a private
 * rating for the team. Reviews show on the product page once our team has checked them.
 */
export default async function ReviewPage({ params }: PageProps<"/review/[token]">) {
  const { token } = await params;
  const form = await getReviewForm(token);
  if (!form) {
    return (
      <section className="container-site grid max-w-xl gap-3 py-12 sm:py-20">
        <h1 className="text-h2 text-ink">This review link does not work</h1>
        <p className="text-sm text-muted-ink">It may have been copied only in part, or the order is not marked delivered yet. Open the link from the email again, or reply to that email and we will help.</p>
        <Link href="/" className="text-sm font-semibold text-brand-700 hover:text-brand-950">
          Go to the shop →
        </Link>
      </section>
    );
  }
  return (
    <section className="container-site grid max-w-3xl gap-4 py-6 sm:gap-6 sm:py-12">
      <div className="grid gap-1.5">
        <p className="text-sm font-semibold text-brand-700">Order {form.orderNumber}</p>
        <h1 className="text-h2 text-ink">{form.firstName ? `${form.firstName}, how is everything?` : "How is everything?"}</h1>
        <p className="text-sm text-muted-ink">Rate what you bought and help other buyers choose. Good or bad, we publish honest reviews; our team only checks for spam, offensive words and personal details first.</p>
      </div>
      <ReviewForm token={token} form={form} />
    </section>
  );
}
