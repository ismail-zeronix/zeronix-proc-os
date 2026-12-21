"use client";

import { CalendarRange } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { fromDate, toDate } from "@/components/date-field";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { dayShort } from "@/lib/day-input";
import { cn } from "cn";

export interface RangeChoice {
  label: string;
  from: string;
  to: string;
}

/**
 * A period for a report or a list: one button showing it ("1 Dec 2026 – 31 Dec 2026"), opening the quick periods and a
 * calendar (two months, one on a phone) to drag a range. Opens `href` with `from` and `to` added (the server reads them as today).
 */
export function DateRangeField({ from, to, href, choices, className }: { from: string; to: string; href: string; choices: RangeChoice[]; className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<DateRange | undefined>({ from: toDate(from), to: toDate(to) });
  // Two months side by side; one on a phone, where two would push Show off the screen.
  const [months, setMonths] = useState(2);
  const go = (f: string, t: string) => {
    setOpen(false);
    const sep = href.includes("?") ? "&" : "?";
    router.push(`${href}${sep}from=${f}&to=${t}`);
  };
  const label = `${dayShort(from)} – ${dayShort(to)}`;

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setRange({ from: toDate(from), to: toDate(to) });
          setMonths(window.matchMedia("(max-width: 639px)").matches ? 1 : 2);
        }
      }}
    >
      <PopoverTrigger render={<Button variant="outline" size="sm" className={cn("tabular-nums", className)} />} aria-label={`Period: ${label}. Change`}>
        <CalendarRange /> {label}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2">
        <div className="flex gap-2 max-sm:flex-col">
          <div className="grid content-start gap-0.5 sm:w-36 sm:border-r sm:pr-2 max-sm:grid-cols-2">
            {choices.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={() => go(c.from, c.to)}
                className={cn("flex h-7 items-center rounded-md px-2 text-left text-xs outline-none hover:bg-muted focus-visible:bg-muted", c.from === from && c.to === to ? "font-semibold text-primary" : "text-foreground")}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="grid gap-2">
            <Calendar mode="range" numberOfMonths={months} showOutsideDays={months === 1} defaultMonth={toDate(from)} selected={range} onSelect={setRange} />
            <div className="flex items-center justify-end gap-2 border-t pt-2">
              <span className="mr-auto text-xs text-muted-foreground tabular-nums">
                {range?.from ? dayShort(fromDate(range.from)) : "Pick the first day"}
                {range?.from && (range.to ? ` – ${dayShort(fromDate(range.to))}` : " – pick the last day")}
              </span>
              <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" disabled={!range?.from || !range?.to} onClick={() => range?.from && range.to && go(fromDate(range.from), fromDate(range.to))}>
                Show
              </Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
