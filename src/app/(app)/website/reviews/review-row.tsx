"use client";

import { Check, EyeOff, Eye, ExternalLink, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { REJECT_REASONS, type RejectReason } from "@/lib/website/reviews-core";
import { moderateReviewsAction, reviewPhotoHiddenAction } from "../review-actions";

export function StarsText({ value }: { value: number }) {
  return (
    <span className="font-semibold tracking-tight text-amber-500" aria-label={`${value} of 5 stars`}>
      {"★".repeat(value)}
      <span className="text-muted-foreground/40">{"★".repeat(5 - value)}</span>
    </span>
  );
}

export interface ReviewRowData {
  id: number;
  status: "pending" | "approved" | "rejected";
  rating: number;
  title: string;
  body: string;
  author: string;
  email: string;
  product: string;
  productHref: string | null;
  order: string;
  when: string;
  rejectReason: string;
  photos: { id: number; hidden: boolean }[];
}

/** One buyer review: what they wrote, their photos (hide one without hiding the review) and approve / not shown. */
export function ReviewRow({ review: r, admin }: { review: ReviewRowData; admin: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [reason, setReason] = useState<RejectReason | "">("");
  const [rejecting, setRejecting] = useState(false);

  const decide = (decision: "approved" | "rejected") =>
    start(async () => {
      const res = await moderateReviewsAction([r.id], decision, decision === "rejected" ? (reason as RejectReason) || null : null);
      if (res.error !== undefined) return void toast.error(res.error);
      toast.success(decision === "approved" ? "Review is live on the product page" : "Review will not be shown");
      setRejecting(false);
      router.refresh();
    });
  const togglePhoto = (id: number, hidden: boolean) =>
    start(async () => {
      const res = await reviewPhotoHiddenAction(id, hidden);
      if (res.error !== undefined) return void toast.error(res.error);
      router.refresh();
    });

  return (
    <li className="grid gap-3 rounded-lg border bg-card p-3 lg:grid-cols-[1fr_16rem]">
      <div className="grid content-start gap-1.5 text-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StarsText value={r.rating} />
          {r.productHref ? (
            <a href={r.productHref} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium hover:underline">
              {r.product} <ExternalLink className="size-3 text-muted-foreground" />
            </a>
          ) : (
            <span className="font-medium">{r.product}</span>
          )}
          <span className="ml-auto text-xs text-muted-foreground">{r.when}</span>
        </div>
        {r.title && <p className="font-semibold">{r.title}</p>}
        <p className="whitespace-pre-wrap">{r.body}</p>
        {r.photos.length > 0 && (
          <ul className="flex flex-wrap gap-2 pt-1">
            {r.photos.map((p, i) => (
              <li key={p.id} className={cn("relative size-24 overflow-hidden rounded-md border bg-muted", p.hidden && "opacity-40")}>
                <a href={`/api/website-review-photo/${p.id}`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a staff-only photo route */}
                  <img src={`/api/website-review-photo/${p.id}`} alt={`Buyer photo ${i + 1}`} className="size-full object-cover" />
                </a>
                {admin && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => togglePhoto(p.id, !p.hidden)}
                    title={p.hidden ? "Show this photo" : "Hide this photo (screenshot, a person's face, not the product)"}
                    aria-label={p.hidden ? `Show photo ${i + 1}` : `Hide photo ${i + 1}`}
                    className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
                  >
                    {p.hidden ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">
          {r.author} · {r.email} · order {r.order || "(deleted)"} · verified buyer
        </p>
      </div>
      <div className="grid content-start gap-2">
        {r.status === "rejected" && r.rejectReason && (
          <p className="rounded-md bg-muted px-2 py-1.5 text-xs">Not shown: {REJECT_REASONS[r.rejectReason as RejectReason] ?? r.rejectReason}</p>
        )}
        {admin && r.status !== "approved" && (
          <Button size="sm" pending={pending} onClick={() => decide("approved")}>
            <Check className="size-3.5" /> Approve
          </Button>
        )}
        {admin && r.status !== "rejected" && !rejecting && (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => setRejecting(true)}>
            <X className="size-3.5" /> {r.status === "approved" ? "Take down" : "Do not show"}
          </Button>
        )}
        {admin && rejecting && (
          <div className="grid gap-1.5 rounded-md border p-2">
            <NativeSelect aria-label="Why it cannot be shown" value={reason} onChange={(e) => setReason(e.target.value as RejectReason)}>
              <NativeSelectOption value="">Why? (a low rating is not a reason)</NativeSelectOption>
              {Object.entries(REJECT_REASONS).map(([k, v]) => (
                <NativeSelectOption key={k} value={k}>
                  {v}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <div className="flex gap-1.5">
              <Button size="sm" variant="destructive" pending={pending} disabled={!reason} onClick={() => decide("rejected")} className="flex-1">
                Confirm
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}
