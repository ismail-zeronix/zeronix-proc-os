import { BadgeCheck } from "lucide-react";
import { SectionHeading } from "@/components/brand/action";
import type { SiteReviews } from "@/lib/contract";
import { Stars } from "./stars";

/**
 * Buyer reviews on a product page: the average with the count per star, then each review with its photos. Every review
 * comes from a buyer (the link is emailed after delivery), so each carries "Verified buyer". Shown only when there is at
 * least one; the same reviews are in the page's Product JSON-LD.
 */
export function ProductReviews({ reviews, name }: { reviews: SiteReviews; name: string }) {
  const most = Math.max(1, ...reviews.stars);
  return (
    <section id="reviews" className="container-site scroll-mt-32 py-5 sm:py-10">
      <SectionHeading tag="Reviews" title={`What buyers say about the ${name}`} />
      <div className="mt-3 grid gap-5 sm:mt-5 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-8">
        <div className="grid content-start gap-3 rounded-card border border-line/70 bg-panel p-4 lg:sticky lg:top-24 lg:self-start">
          <div className="flex items-end gap-3">
            <span className="font-heading text-4xl font-semibold text-ink tabular-nums">{reviews.average.toFixed(1)}</span>
            <span className="grid gap-1 pb-1">
              <Stars value={reviews.average} />
              <span className="text-xs text-muted-ink">
                {reviews.count} review{reviews.count === 1 ? "" : "s"}
              </span>
            </span>
          </div>
          <ul className="grid gap-1.5" aria-label="Reviews per star">
            {[5, 4, 3, 2, 1].map((s) => (
              <li key={s} className="grid grid-cols-[2.5rem_minmax(0,1fr)_2rem] items-center gap-2 text-xs text-muted-ink">
                <span>{s} star</span>
                <span className="h-2 overflow-hidden rounded-full bg-surface-soft">
                  <span className="block h-full rounded-full bg-amber-400" style={{ width: `${(reviews.stars[s - 1] / most) * 100}%` }} />
                </span>
                <span className="text-right tabular-nums">{reviews.stars[s - 1]}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-ink">Only buyers can review: we email a link after their order is delivered, and we publish good and bad reviews alike.</p>
        </div>
        <ul className="grid content-start gap-3">
          {reviews.items.map((r) => (
            <li key={r.id} className="grid gap-2 rounded-card border border-line/70 bg-panel p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Stars value={r.rating} />
                {r.title && <h3 className="text-sm font-semibold text-ink">{r.title}</h3>}
              </div>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-ink">
                <span className="font-semibold text-ink">{r.author}</span>
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <BadgeCheck className="size-3.5" /> Verified buyer
                </span>
                <time dateTime={r.date}>{new Date(r.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dubai" })}</time>
              </p>
              <p className="text-sm leading-relaxed whitespace-pre-line text-ink">{r.body}</p>
              {r.photos.length > 0 && (
                <ul className="flex flex-wrap gap-2" aria-label="Buyer's photos">
                  {r.photos.map((ph, i) => (
                    <li key={ph.src}>
                      <a href={ph.src} target="_blank" rel="noreferrer" className="block size-20 overflow-hidden rounded-lg border border-line bg-surface-soft sm:size-24">
                        {/* eslint-disable-next-line @next/next/no-img-element -- a buyer's photo, served as it was approved */}
                        <img src={ph.src} alt={`Photo ${i + 1} from ${r.author}`} width={ph.width || undefined} height={ph.height || undefined} loading="lazy" className="size-full object-cover" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
