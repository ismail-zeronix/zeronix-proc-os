import Link from "next/link";
import { Children } from "react";

/** How many stand beside each other, by how many there are and by the room, so no number is ever left alone on a line. */
const COLS = ["", "", "grid-cols-2", "grid-cols-2 @lg:grid-cols-3 [&>:last-child]:col-span-2 @lg:[&>:last-child]:col-span-1", "grid-cols-2 @3xl:grid-cols-4", "grid-cols-2 @lg:grid-cols-3 @4xl:grid-cols-5 [&>:last-child]:col-span-2 @4xl:[&>:last-child]:col-span-1", "grid-cols-2 @lg:grid-cols-3 @5xl:grid-cols-6"];

/** A few key numbers in one slim strip, six at most. */
export function Figures({ children }: { children: React.ReactNode }) {
  return (
    <div className="@container overflow-hidden rounded-lg border bg-card">
      <div className={`-ms-px -mt-px grid ${COLS[Math.min(Children.toArray(children).length, 6)]}`}>{children}</div>
    </div>
  );
}

/** One number. With `href` the whole tile opens the list behind it. */
export function Figure({ label, hint, href, className = "", children }: { label: string; hint?: React.ReactNode; href?: string; className?: string; children: React.ReactNode }) {
  const inside = (
    <>
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className="text-lg leading-snug font-semibold whitespace-nowrap text-heading">{children}</p>
      {hint && <div className="truncate text-xs text-muted-foreground">{hint}</div>}
    </>
  );
  if (!href) return <div className={`min-w-0 border-s border-t px-3 py-2 ${className}`}>{inside}</div>;
  return (
    <Link href={href} className={`min-w-0 border-s border-t px-3 py-2 outline-none ${className} hover:bg-surface-sunken focus-visible:bg-surface-sunken`}>
      {inside}
    </Link>
  );
}
