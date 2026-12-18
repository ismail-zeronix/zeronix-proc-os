import type { LucideIcon } from "lucide-react";
import Link from "next/link";

export interface NeedLine {
  key: string;
  icon: LucideIcon;
  /** A text colour token: text-danger-fg, text-warning-fg… */
  tone: string;
  text: string;
  hint?: string;
  href: string;
}

/** "What needs you": one line per kind of open work, the most pressing first. */
export function NeedsList({ lines }: { lines: NeedLine[] }) {
  return (
    <ul className="divide-y">
      {lines.map((n) => (
        <li key={n.key}>
          <Link href={n.href} className="flex items-center gap-2.5 px-3 py-[0.4375rem] outline-none hover:bg-surface-sunken focus-visible:bg-surface-sunken">
            <n.icon className={`size-4 shrink-0 ${n.tone}`} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-sm leading-snug font-medium text-heading">{n.text}</span>
              {n.hint && <span className="block truncate text-xs text-muted-foreground">{n.hint}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export interface AmountLine {
  id: number | string;
  name: string;
  /** Printed. */
  amount: string;
  /** A short red word after the name ("late", "due Sat"). */
  flag?: string;
  /** Quiet words under the name. */
  hint?: string;
  href?: string;
  /** A small button at the end ("Pay", "Deliver"). */
  action?: { label: string; href: string };
}

/** Names with an amount: who owes most, bills due soon, orders to deliver. */
export function AmountList({ lines }: { lines: AmountLine[] }) {
  return (
    <ul className="divide-y text-sm">
      {lines.map((r) => {
        const inside = (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-heading">{r.name}</span>
              {r.hint && <span className="block truncate text-xs text-muted-foreground">{r.hint}</span>}
            </span>
            {r.flag && <span className="shrink-0 text-xs text-danger-fg">{r.flag}</span>}
            <span className="shrink-0 font-medium text-heading tabular-nums">{r.amount}</span>
          </>
        );
        const look = "flex min-w-0 flex-1 items-center gap-2 px-3 py-[0.4375rem]";
        return (
          <li key={r.id} className="flex items-center hover:bg-surface-sunken">
            {r.href ? (
              <Link href={r.href} className={`${look} outline-none focus-visible:bg-surface-sunken`}>
                {inside}
              </Link>
            ) : (
              <div className={look}>{inside}</div>
            )}
            {r.action && (
              <Link href={r.action.href} className="me-3 shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium hover:bg-muted">
                {r.action.label}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The two columns of a home: the work on the left, a narrow column of short lists on the right. */
export function HomeColumns({ main, side, sideFirstOnPhone = false }: { main: React.ReactNode; side: React.ReactNode; sideFirstOnPhone?: boolean }) {
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="grid min-w-0 gap-3">{main}</div>
      <div className={`grid min-w-0 gap-3 ${sideFirstOnPhone ? "max-lg:order-first" : ""}`}>{side}</div>
    </div>
  );
}
