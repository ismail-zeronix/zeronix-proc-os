"use client";

import { ImageDown, MousePointerClick, PauseCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { nextLook, type PictureQueueStatus } from "@/lib/website/picture-queue-core";
import { pictureQueueAction, retryPicturesAction } from "../catalog-actions";

/** "14:30 (in 2 h 5 min)" for a time ahead, in the viewer's own clock. */
function until(iso: string, now: number): string {
  const at = new Date(iso);
  const min = Math.max(1, Math.round((at.getTime() - now) / 60_000));
  const span = min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
  return `${at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} (in ${span})`;
}

/**
 * The picture queue above the Products table: how many imported products have their pictures, which one the worker is
 * on (picture 2 of 4), a pause when the shop refuses us, and Retry. Asks the server only while the queue is moving
 * (nextLook); paused, finished or in a hidden tab it asks nothing.
 * The page keys it on the server's numbers, so a re-render with news (import, retry) starts it afresh.
 */
export function PictureProgress({ initial }: { initial: PictureQueueStatus }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [now, setNow] = useState(() => Date.now());
  const [pending, start] = useTransition();
  // clock times only in the browser: the server runs on UTC, the viewer on their own time
  const inBrowser = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const seen = useRef(`${initial.done}/${initial.failed}/${initial.waiting}`);

  const active = s.waiting > 0;
  const [failures, setFailures] = useState(0);

  /** One question to the server; news (a product done, e.g. sent by the picture helper) refreshes the table too. */
  const lookOnce = useCallback(async () => {
    const res = await pictureQueueAction().catch(() => null);
    setNow(Date.now());
    if (!res || res.error !== undefined) return void setFailures((f) => f + 1);
    setFailures(0);
    setS(res.value);
    const key = `${res.value.done}/${res.value.failed}/${res.value.waiting}`;
    if (key !== seen.current) {
      seen.current = key;
      router.refresh();
    }
  }, [router]);

  // the next look while the queue moves; a hidden tab asks nothing (the look on return below takes over)
  useEffect(() => {
    const delay = failures ? Math.min(30_000 * failures, 5 * 60_000) : nextLook(s, Date.now());
    if (delay === null) return; // paused or nothing waiting: quiet until Retry or a reload
    const t = setTimeout(() => !document.hidden && void lookOnce(), delay);
    return () => clearTimeout(t);
  }, [s, failures, lookOnce]);

  // back on this tab (for example after sending pictures with the picture helper): one look, even while paused
  useEffect(() => {
    const onShow = () => !document.hidden && void lookOnce();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [lookOnce]);

  const paused = s.pausedUntil && Date.parse(s.pausedUntil) > now ? s.pausedUntil : null;
  if (!active && !s.failedAll) return null;

  const retry = () =>
    start(async () => {
      const res = await retryPicturesAction();
      if (res.error !== undefined) return void toast.error(res.error);
      toast.success(res.value.requeued ? `${res.value.requeued} product(s) back in the queue` : "The queue tries again within a minute");
      router.refresh();
    });

  const finished = s.done + s.failed;
  const pct = s.total ? Math.round((finished / s.total) * 100) : 0;
  const next = s.nextAt && Date.parse(s.nextAt) > now ? s.nextAt : null;

  let line: React.ReactNode;
  if (!active) line = <span className="text-red-700 dark:text-red-400">{s.failedAll} product(s) could not get their pictures. Hover &ldquo;Failed&rdquo; in the list for the reason.</span>;
  else if (s.current)
    line = (
      <>
        Now:{" "}
        <Link href={`/website/products/${s.current.productId}`} className="font-medium text-foreground hover:underline">
          {s.current.name}
        </Link>{" "}
        · {s.current.found ? `picture ${Math.min(s.current.pictures + 1, s.current.found)} of ${s.current.found}` : "reading the product page"}
      </>
    );
  else if (paused)
    line = (
      <span className="text-amber-700 dark:text-amber-500">
        Paused{inBrowser ? ` until ${until(paused, now)}` : ""}: {s.reason || "the shop refused us"}. The queue waits instead of working around it.
      </span>
    );
  else if (next) line = <>Next product {inBrowser ? `at ${until(next, now)}` : "in a few minutes"}. One product every 2–3 minutes, so the shop is never overloaded.</>;
  else line = "Starting within a minute.";

  return (
    <div className="rounded-md border px-3 py-2 text-xs" aria-live="polite">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {paused && !s.current ? <PauseCircle className="size-3.5 text-amber-600" /> : <ImageDown className={`size-3.5 text-muted-foreground ${s.current ? "animate-pulse" : ""}`} />}
        {active && (
          <span className="font-medium tabular-nums">
            Pictures {finished} of {s.total} products
            {s.failed ? <span className="text-red-700 dark:text-red-400"> · {s.failed} failed</span> : null}
          </span>
        )}
        <span className="order-last w-full min-w-0 truncate text-muted-foreground sm:order-none sm:w-auto sm:flex-1">{line}</span>
        {(s.failedAll > 0 || paused) && (
          <Button size="xs" variant="outline" nativeButton={false} render={<Link href="/website/products/helper" />} title="The shop refuses our server: send the pictures from the shop page in your own browser">
            <MousePointerClick /> Use your browser instead
          </Button>
        )}
        {(s.failedAll > 0 || paused) && (
          <Button size="xs" variant="outline" onClick={retry} disabled={pending} title={paused ? "Lift the pause and try now. If the shop still refuses, the queue pauses again, for longer." : "Put the failed products back in the queue"}>
            <RotateCw className={pending ? "animate-spin" : ""} /> {s.failedAll ? `Retry ${s.failedAll} failed` : "Retry now"}
          </Button>
        )}
      </div>
      {active && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={s.total} aria-valuenow={finished} aria-label="Pictures fetched">
          <div className={`h-full rounded-full transition-[width] duration-500 ${paused && !s.current ? "bg-amber-500" : "bg-primary"}`} style={{ width: `${Math.max(pct, 2)}%` }} />
        </div>
      )}
    </div>
  );
}
