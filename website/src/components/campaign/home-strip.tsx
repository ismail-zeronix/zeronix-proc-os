import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { SiteCampaignsResponse } from "@/lib/contract";

/** One line above the home hero for the offer an admin promoted, in its theme colour, while it is live. */
export function OfferStrip({ home }: { home: SiteCampaignsResponse["home"] }) {
  if (!home) return null;
  return (
    <Link
      href={`/offers/${home.slug}`}
      data-promo={`cp:${home.slug}:home-strip`}
      className="flex items-center justify-center gap-2 px-4 py-2.5 text-center text-sm font-semibold hover:opacity-95"
      style={{ background: home.primary, color: home.onPrimary }}
    >
      <span className="min-w-0 truncate">{home.stripText}</span>
      <span className="inline-flex shrink-0 items-center gap-1 underline underline-offset-2">
        Shop the offer <ArrowRight className="size-4" aria-hidden />
      </span>
    </Link>
  );
}
