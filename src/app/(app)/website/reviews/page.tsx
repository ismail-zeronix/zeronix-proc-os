import Link from "next/link";
import { Pager, pageParam } from "@/components/pager";
import { LIST_PAGE } from "@/components/list-page";
import { requireApp } from "@/lib/auth/session";
import { ago } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listReviews, reviewCounts, serviceFeedback, type ReviewStatus } from "@/lib/website/reviews";
import { ReviewRow, StarsText } from "./review-row";

export const metadata = { title: "Reviews · Zeronix Website" };

const SIZE = 25;
const SITE = (process.env.SITE_PUBLIC_URL || "https://zeronixtech.com").replace(/\/+$/, "");
const TABS = [
  { key: "pending", label: "To check" },
  { key: "approved", label: "Live" },
  { key: "rejected", label: "Not shown" },
  { key: "service", label: "Service feedback" },
] as const;

/**
 * Product reviews from verified buyers (the emailed link of a delivered order) waiting for an admin, the live ones, the
 * ones not shown, and the private delivery/service ratings. Google's rule: never hold a review back for being negative.
 */
export default async function ReviewsPage({ searchParams }: PageProps<"/website/reviews">) {
  const access = await requireApp("website");
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.tab)?.key ?? "pending";
  const page = pageParam(sp.page);
  const admin = access.user.role === "admin";
  const [counts, list, service] = await Promise.all([
    reviewCounts(),
    tab === "service" ? null : listReviews(tab as ReviewStatus, page, SIZE),
    tab === "service" ? serviceFeedback(page, SIZE) : null,
  ]);
  const total = list?.total ?? service?.total ?? 0;

  return (
    <div className={LIST_PAGE}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-sm font-semibold">Reviews</h1>
        <nav className="flex flex-wrap gap-1">
          {TABS.map((t) => (
            <Link key={t.key} href={`/website/reviews?tab=${t.key}`} className={cn("rounded-md px-2.5 py-1 text-sm", tab === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
              {t.label}
              {t.key !== "service" && <span className="ml-1 tabular-nums opacity-70">{counts[t.key]}</span>}
            </Link>
          ))}
        </nav>
        <span className="ml-auto text-xs text-muted-foreground">{admin ? "Approve every honest review, good or bad. Hide only for the reasons listed." : "Only an admin can approve or reject."}</span>
      </div>

      {list && list.rows.length === 0 && <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">{tab === "pending" ? "Nothing to check." : "No reviews here yet."}</p>}
      {list && (
        <ul className="grid gap-2">
          {list.rows.map((r) => (
            <ReviewRow
              key={r.id}
              admin={admin}
              review={{ id: r.id, status: r.status, rating: r.rating, title: r.title, body: r.body, author: r.authorName, email: r.email, product: r.product, productHref: r.productHref ? `${SITE}${r.productHref}` : null, order: r.order, when: ago(r.createdAt), rejectReason: r.rejectReason, photos: r.photos }}
            />
          ))}
        </ul>
      )}

      {service && (
        <>
          <p className="text-sm">
            {service.average === null ? "No service ratings yet." : (
              <>
                Average <span className="font-semibold">{service.average}</span> of 5 from {service.total} {service.total === 1 ? "order" : "orders"}. <span className="text-muted-foreground">Private: never shown on the site.</span>
              </>
            )}
          </p>
          <ul className="grid gap-2">
            {service.rows.map((s) => (
              <li key={s.id} className="grid gap-1 rounded-lg border bg-card p-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <StarsText value={s.rating} />
                  <span className="font-medium">{s.name}</span>
                  <a href={`mailto:${s.email}`} className="text-primary hover:underline">
                    {s.email}
                  </a>
                  <Link href={`/website/orders?tab=delivered`} className="text-muted-foreground hover:underline">
                    {s.order}
                  </Link>
                  {s.at && <span className="ml-auto text-xs text-muted-foreground">{ago(s.at)}</span>}
                </div>
                {s.comment && <p className="whitespace-pre-wrap">{s.comment}</p>}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="sticky bottom-(--mobile-nav-h) z-20 -mx-1 mt-auto flex min-h-12 items-center border-t bg-background/95 py-2 pr-1 pl-1 backdrop-blur md:pr-20">
        <div className="ml-auto">
          <Pager path="/website/reviews" params={sp} page={page} total={total} pageSize={SIZE} showSingle />
        </div>
      </div>
    </div>
  );
}
