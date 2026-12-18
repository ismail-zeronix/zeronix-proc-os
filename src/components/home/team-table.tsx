import Link from "next/link";
import { UserAvatar } from "@/components/user-avatar";

export interface TeamRow {
  id: number;
  name: string;
  /** Sold this month, printed. */
  sold: string;
  /** Share of their target, or null without one. */
  pct: number | null;
  quotes: number;
  /** Follow-ups that are late. */
  late: number;
  /** Where a row leads; none = not a link. */
  href?: string;
}

/** A row that is a link only when it has somewhere to go. */
const Row = ({ href, className, children }: { href?: string; className: string; children: React.ReactNode }) =>
  href ? (
    <Link href={href} data-link className={className}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );

/** The people who sell, this month: sold, the target bar, quotes waiting and late follow-ups. */
export function TeamTable({ rows }: { rows: TeamRow[] }) {
  return (
    <ul className="divide-y text-sm">
      {rows.map((r) => (
        <li key={r.id}>
          <Row href={r.href} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-2.5 px-3 py-[0.4375rem] outline-none data-[link]:hover:bg-surface-sunken focus-visible:bg-surface-sunken md:grid-cols-[1.5rem_minmax(7rem,1fr)_6.5rem_minmax(6rem,9rem)_5rem_4.5rem]">
            <UserAvatar name={r.name} size={24} />
            <span className="truncate font-medium text-heading">{r.name}</span>
            <span className="text-end font-medium text-heading tabular-nums">{r.sold}</span>
            <span className="flex items-center gap-2 max-md:col-span-2 max-md:col-start-2">
              {r.pct === null ? (
                <span className="text-xs text-muted-foreground">No target</span>
              ) : (
                <>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <span className={`block h-full rounded-full ${r.pct >= 100 ? "bg-success" : "bg-primary-solid"}`} style={{ width: `${Math.min(r.pct, 100)}%` }} />
                  </span>
                  <span className="w-9 text-end text-xs text-muted-foreground tabular-nums">{Math.round(r.pct)}%</span>
                </>
              )}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums max-md:hidden">
              {r.quotes} {r.quotes === 1 ? "quote" : "quotes"}
            </span>
            <span className={`text-xs tabular-nums max-md:hidden ${r.late ? "font-medium text-danger-fg" : "text-muted-foreground"}`}>{r.late ? `${r.late} late` : "on time"}</span>
          </Row>
        </li>
      ))}
    </ul>
  );
}
