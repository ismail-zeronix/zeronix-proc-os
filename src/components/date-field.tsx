"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Key } from "@/components/key-hints";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { addDays, addMonths, dayChoices, dayText, isDay, localToday, readDay } from "@/lib/day-input";
import { cn } from "cn";

/** YYYY-MM-DD ↔ a local Date for the calendar (noon, so no clock change moves the day). */
export const toDate = (day: string) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), 12);
export const fromDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export interface DateFieldProps {
  id?: string;
  /** Sent with a form as YYYY-MM-DD (a hidden input), like a date input. */
  name?: string;
  value?: string;
  defaultValue?: string;
  /** Called with the new day (YYYY-MM-DD, or "" when cleared), shaped like an input's change event. */
  onChange?: (e: { target: { value: string } }) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  "aria-label"?: string;
  /** The quick choices; by default from min/max: a field that stops at today gets past days, one that starts at today future ones. */
  choices?: "past" | "future" | "any";
}

/**
 * A date you can type or pick. Typing takes 19/12, 19 dec, t (today), +30 and more (lib/day-input.ts); ↑ ↓ move a day,
 * Shift ↑ ↓ a month, Alt ↓ opens the calendar. Beside the calendar sit quick choices such as Today or End of month.
 * Drop-in for <Input type="date">: same value, onChange(e.target.value), min, max and name.
 */
export function DateField({ id, name, value, defaultValue, onChange, min, max, disabled, required, className, "aria-label": ariaLabel, choices }: DateFieldProps) {
  const controlled = value !== undefined;
  const [own, setOwn] = useState(defaultValue ?? "");
  const day = (controlled ? value : own) ?? "";
  const [text, setText] = useState(dayText(day));
  const [bad, setBad] = useState(false);
  const [open, setOpen] = useState(false);
  const typing = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  // A new value from outside (or after a pick) shows in the box unless the person is typing.
  useEffect(() => {
    if (!typing.current) setText(dayText(day));
  }, [day]);

  const inRange = (d: string) => (!min || d >= min) && (!max || d <= max);
  const commit = (d: string) => {
    typing.current = false;
    setBad(false);
    setText(dayText(d));
    if (d === day) return;
    if (!controlled) setOwn(d);
    onChange?.({ target: { value: d } });
  };
  const readTyped = () => {
    const d = readDay(text, localToday());
    if (d === null || (d && !inRange(d))) {
      // Unreadable or outside the allowed days: show what was there before.
      typing.current = false;
      setBad(false);
      setText(dayText(day));
      return;
    }
    commit(d);
  };
  const step = (by: (d: string) => string) => {
    const next = by(day || localToday());
    if (inRange(next)) commit(next);
  };

  const today = localToday();
  const kind = choices ?? (max && max <= today && !min ? "past" : min && min >= today && !max ? "future" : max && max <= today ? "past" : "any");
  const quick = dayChoices(today, kind).filter((c) => inRange(c.day));

  return (
    <div className={cn("relative w-full min-w-0", className)}>
      {name && <input type="hidden" name={name} value={day} />}
      <input
        ref={input}
        id={id}
        data-slot="input"
        inputMode="text"
        autoComplete="off"
        placeholder="DD/MM/YYYY"
        aria-label={ariaLabel}
        aria-invalid={bad || undefined}
        disabled={disabled}
        required={required}
        value={text}
        onChange={(e) => {
          typing.current = true;
          setText(e.target.value);
          setBad(e.target.value.trim() !== "" && readDay(e.target.value, localToday()) === null);
        }}
        onBlur={readTyped}
        onKeyDown={(e) => {
          if (e.key === "Enter" && typing.current) {
            readTyped();
            return;
          }
          if (e.key === "ArrowDown" && e.altKey) {
            e.preventDefault();
            setOpen(true);
            return;
          }
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const n = e.key === "ArrowUp" ? 1 : -1;
            step((d) => (e.shiftKey ? addMonths(d, n) : addDays(d, n)));
          }
        }}
        className="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent py-1 pr-8 pl-2.5 text-base tabular-nums transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm"
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          disabled={disabled}
          aria-label="Open the calendar"
          title="Open the calendar (Alt ↓)"
          className="absolute top-1/2 right-1 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
        >
          <CalendarDays className="size-4" />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto p-2" finalFocus={input}>
          <div className="flex gap-2 max-sm:flex-col">
            {quick.length > 0 && (
              <div className="grid content-start gap-0.5 border-border sm:w-36 sm:border-r sm:pr-2 max-sm:grid-cols-2">
                {quick.map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() => {
                      commit(c.day);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex h-7 items-center justify-between gap-2 rounded-md px-2 text-left text-xs outline-none hover:bg-muted focus-visible:bg-muted",
                      c.day === day ? "font-semibold text-primary" : "text-foreground"
                    )}
                  >
                    {c.label}
                    <span className="text-[11px] text-muted-foreground tabular-nums">{dayText(c.day).slice(0, 5)}</span>
                  </button>
                ))}
              </div>
            )}
            <Calendar
              mode="single"
              autoFocus
              selected={isDay(day) ? toDate(day) : undefined}
              defaultMonth={isDay(day) ? toDate(day) : toDate(max && max < today ? max : today)}
              disabled={[...(min ? [{ before: toDate(min) }] : []), ...(max ? [{ after: toDate(max) }] : [])]}
              onSelect={(d) => {
                if (!d) return;
                commit(fromDate(d));
                setOpen(false);
              }}
            />
          </div>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t pt-1.5 text-[11px] text-muted-foreground max-sm:hidden">
            Type <Key>t</Key> today, <Key>+30</Key> in 30 days, <Key>19/12</Key> · <Key>↑</Key>
            <Key>↓</Key> a day in the box
          </p>
        </PopoverContent>
      </Popover>
    </div>
  );
}
