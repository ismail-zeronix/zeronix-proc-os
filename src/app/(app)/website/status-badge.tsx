import Link from "next/link";
import { Badge } from "@/components/ui/badge";

/**
 * "12 / 15" products on the site / in all (drafts too) for a category or brand, linking to those products. None on the
 * site shows amber: the page is empty, so the site hides it from Google.
 */
export function ProductCount({ href, live, all }: { href: string; live: number; all: number }) {
  if (!all) return <span className="text-muted-foreground tabular-nums">0</span>;
  return (
    <Link href={href} className="tabular-nums hover:underline" title={live ? `${live} on the site, ${all - live} not published` : "None published: the page is empty and hidden from Google"}>
      <span className={live ? "" : "text-amber-700 dark:text-amber-500"}>{live}</span>
      <span className="text-muted-foreground"> / {all}</span>
    </Link>
  );
}

/** Draft / Published / Archived, the same everywhere in the Website app. */
export function StatusBadge({ status }: { status: string }) {
  if (status === "published") return <Badge className="bg-emerald-600/10 text-emerald-700 dark:text-emerald-400">Published</Badge>;
  if (status === "archived") return <Badge variant="outline">Archived</Badge>;
  if (status === "scheduled") return <Badge variant="secondary">Scheduled</Badge>;
  return <Badge variant="secondary">Draft</Badge>;
}
