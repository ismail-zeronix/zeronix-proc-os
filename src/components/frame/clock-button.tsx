"use client";

import { Clock, LogIn, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { useNow, usePunch, workedMinutes, type PunchProps } from "@/components/attendance/punch-toggle";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { dubaiMinutes, formatDuration, formatHm } from "@/lib/attendance";
import { TZ } from "@/lib/dates";

/** Fired by the punch gate's toast so "Punch in" opens this window from any page. */
export const OPEN_PUNCH_EVENT = "zeronix:open-punch";

/** Punch in and out from any page, for companies that keep attendance: a quiet button with the state and the time worked. */
export function ClockButton({ punchedIn, since, closedMinutes, hours }: PunchProps) {
  const now = useNow();
  const [open, setOpen] = useState(false);
  const { toggle, pending, dialog } = usePunch({ punchedIn, hours });
  const worked = workedMinutes(closedMinutes, since, now);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_PUNCH_EVENT, show);
    return () => window.removeEventListener(OPEN_PUNCH_EVENT, show);
  }, []);

  const line = (label: string, value: string) => (
    <div className="flex justify-between gap-3 text-muted-foreground">
      <span>{label}</span>
      <span className="font-medium text-foreground tabular-nums" suppressHydrationWarning>
        {value}
      </span>
    </div>
  );
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger data-punch-allow render={<Button variant="ghost" className="px-2" aria-label={punchedIn ? "You are punched in. Open the clock" : "You are not punched in. Open the clock"} title={punchedIn ? "Punched in" : "Not punched in"} />}>
          <span className="relative">
            <Clock />
            <span className={`absolute -end-0.5 -top-0.5 size-2 rounded-full ring-2 ring-card ${punchedIn ? "bg-success" : "bg-warning"}`} />
          </span>
          <span className="text-xs tabular-nums max-md:hidden" suppressHydrationWarning>
            {punchedIn ? formatDuration(worked) : "Punch in"}
          </span>
        </PopoverTrigger>
        <PopoverContent data-punch-allow align="end" className="w-64 gap-2.5 p-3 text-xs">
          <p className="text-sm font-medium text-heading" suppressHydrationWarning>
            {new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(now)}
          </p>
          <div className="grid gap-1">
            {line("State", punchedIn && since ? `In since ${formatHm(dubaiMinutes(new Date(since)))}` : "Not punched in")}
            {line("Worked today", formatDuration(worked))}
            {line("Work hours", `${formatHm(hours.start)} – ${formatHm(hours.end)}`)}
            {line("Break", `${formatHm(hours.breakStart)} – ${formatHm(hours.breakEnd)}`)}
          </div>
          <Button
            variant={punchedIn ? "outline" : "default"}
            pending={pending}
            onClick={() => {
              setOpen(false);
              toggle();
            }}
          >
            {punchedIn ? <LogOut /> : <LogIn />}
            {punchedIn ? "Punch out" : "Punch in"}
          </Button>
        </PopoverContent>
      </Popover>
      {dialog}
    </>
  );
}
