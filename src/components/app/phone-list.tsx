import Link from "next/link";

/**
 * A list on a phone: two short lines for each row, so a screen shows many of them. The table itself is hidden there
 * (`max-md:hidden` on it); both are drawn from the same rows.
 */
export function PhoneList({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y md:hidden">{children}</ul>;
}

export function PhoneRow({ title, value, hint, side, href, onClick }: { title: React.ReactNode; /** Right end of the first line, usually an amount. */ value?: React.ReactNode; hint?: React.ReactNode; /** Right end of the second line, usually the state. */ side?: React.ReactNode; href?: string; onClick?: () => void }) {
  const inside = (
    <>
      <span className="min-w-0 truncate text-sm font-medium text-heading">{title}</span>
      <span className="text-end text-sm font-medium text-heading tabular-nums">{value}</span>
      <span className="min-w-0 truncate text-xs text-muted-foreground">{hint}</span>
      <span className="text-end text-xs text-muted-foreground tabular-nums">{side}</span>
    </>
  );
  const look = "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-3 py-2 text-start";
  const press = `${look} outline-none active:bg-muted focus-visible:bg-muted`;
  if (href) return <li><Link href={href} className={press}>{inside}</Link></li>;
  return <li>{onClick ? <button type="button" onClick={onClick} className={press}>{inside}</button> : <div className={look}>{inside}</div>}</li>;
}
