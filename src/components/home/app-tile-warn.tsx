"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export interface TileWarning {
  text: string;
  href: string;
}

/** The amber mark on an app tile: something in that app needs clearing. Resting on it (or a press) lists what, each a link. */
export function AppTileWarn({ app, lines }: { app: string; lines: TileWarning[] }) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={100}
        aria-label={`${app}: ${lines.length === 1 ? lines[0].text : `${lines.length} things to clear`}`}
        className="absolute -start-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-warning-subtle text-[0.6875rem] font-bold text-warning-fg shadow-(--shadow-card) ring-2 ring-warning outline-none focus-visible:ring-ring"
      >
        !
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" className="w-64 gap-1 p-2">
        <p className="flex items-center gap-1.5 px-1 text-xs font-semibold text-heading">
          <TriangleAlert className="size-3.5 text-warning-fg" aria-hidden /> {app}: to clear
        </p>
        <ul className="grid">
          {lines.map((l) => (
            <li key={l.href + l.text}>
              <Link href={l.href} className="block rounded-md px-1.5 py-1 text-sm hover:bg-muted">
                {l.text}
              </Link>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
