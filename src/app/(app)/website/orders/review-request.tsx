"use client";

import { Link2, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { reviewLinkAction, sendReviewRequestAction } from "../review-actions";

/**
 * On a delivered web order: email the "review your products" link (it also goes by itself 3 days after delivery), or
 * copy it for WhatsApp. Shows when it last went.
 */
export function ReviewRequest({ orderId, sent, auto }: { orderId: number; sent: { when: string | null; count: number; error: string } | null; auto: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [copying, startCopy] = useTransition();
  const send = () =>
    start(async () => {
      const res = await sendReviewRequestAction(orderId);
      if (res.error !== undefined) return void toast.error(res.error);
      toast.success(`Review request sent to ${res.value.to}`);
      router.refresh();
    });
  const copy = () =>
    startCopy(async () => {
      const res = await reviewLinkAction(orderId);
      if (res.error !== undefined) return void toast.error(res.error);
      await navigator.clipboard.writeText(res.value).then(
        () => toast.success("Review link copied"),
        () => toast.message(res.value),
      );
    });
  return (
    <div className="grid gap-1 rounded-md border border-dashed p-2">
      <div className="flex gap-1.5">
        <Button size="sm" variant="outline" pending={pending} onClick={send} className="flex-1">
          <Star className="size-3.5" /> {sent?.count ? "Send review request again" : "Send review request"}
        </Button>
        <Button size="icon-sm" variant="ghost" pending={copying} onClick={copy} aria-label="Copy the review link" title="Copy the review link (for WhatsApp)">
          <Link2 className="size-3.5" />
        </Button>
      </div>
      <p className="text-[0.6875rem] text-muted-foreground">
        {sent?.error ? <span className="text-red-700 dark:text-red-300">Not sent: {sent.error}</span> : sent?.when ? `Sent ${sent.when}${sent.count > 1 ? ` · ${sent.count} times` : ""}` : auto ? "Goes by itself 3 days after delivery" : "Not sent yet"}
      </p>
    </div>
  );
}
