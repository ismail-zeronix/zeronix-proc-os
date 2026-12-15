import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { Photo } from "@/components/brand/photo";
import type { SiteCollectionCard } from "@/lib/contract";
import { cn } from "@/lib/utils";

/** A collection as a linked card: the /collections hub and {{collection:slug}} in a blog post. */
export function CollectionCard({ c, className }: { c: SiteCollectionCard; className?: string }) {
  return (
    <Link href={`/collections/${c.slug}`} className={cn("group grid h-full grid-cols-[5rem_minmax(0,1fr)] gap-3 rounded-card border border-line/70 bg-panel p-3 hover:border-brand-700/40 sm:p-4", className)}>
      <Photo src={c.image?.src} subject={c.name} ratio="1:1" sizes="80px" className="rounded-inner bg-surface-soft [&_img]:object-contain [&_img]:p-1.5" />
      <span className="grid content-start gap-1">
        <span className="font-semibold text-ink group-hover:text-brand-700">{c.name}</span>
        {c.summary && <span className="line-clamp-2 text-xs text-muted-ink sm:text-sm">{c.summary}</span>}
        <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
          {c.count} model{c.count === 1 ? "" : "s"} <ChevronRight className="size-3.5" aria-hidden />
        </span>
      </span>
    </Link>
  );
}
