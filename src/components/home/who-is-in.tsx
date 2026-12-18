import Link from "next/link";
import { AvatarStack } from "@/components/user-avatar";

type Person = { id: number; name: string };

/** Who has punched in today, and who is not in yet. Opens the attendance page. */
export function WhoIsIn({ inside, away, off }: { inside: Person[]; away: Person[]; off: Person[] }) {
  const line = (label: string, list: Person[], tone = "text-muted-foreground") => (
    <span className="flex min-w-0 items-center gap-2">
      <span className={`w-20 shrink-0 text-xs ${tone}`}>
        {label} <span className="tabular-nums">{list.length}</span>
      </span>
      {list.length ? <AvatarStack users={list} max={6} size={22} /> : <span className="text-xs text-muted-foreground">nobody</span>}
    </span>
  );
  return (
    <Link href="/attendance" className="grid gap-1.5 px-3 py-2.5 outline-none hover:bg-surface-sunken focus-visible:bg-surface-sunken">
      {line("In", inside, "font-medium text-success-fg")}
      {line("Not in yet", away, away.length ? "font-medium text-warning-fg" : undefined)}
      {!!off.length && line("Off today", off)}
    </Link>
  );
}
