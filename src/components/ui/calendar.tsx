"use client"

import * as React from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { DayPicker, getDefaultClassNames } from "react-day-picker"
import { cn } from "cn"

/**
 * A month grid (react-day-picker), drawn with the theme's tokens: today ringed, the chosen day in the main
 * colour, a range as a soft band. Weeks start on Monday. Arrow keys move the day, Page Up/Down the month.
 */
function Calendar({ className, classNames, showOutsideDays = true, ...props }: React.ComponentProps<typeof DayPicker>) {
  const d = getDefaultClassNames()
  return (
    <DayPicker
      weekStartsOn={1}
      showOutsideDays={showOutsideDays}
      className={cn("p-1 text-sm select-none", className)}
      classNames={{
        root: cn("relative", d.root),
        months: cn("relative flex flex-col gap-4 sm:flex-row", d.months),
        month: cn("grid gap-2", d.month),
        nav: cn("absolute inset-x-0 top-0 flex h-7 items-center justify-between", d.nav),
        button_previous: cn("inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40", d.button_previous),
        button_next: cn("inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40", d.button_next),
        month_caption: cn("flex h-7 items-center justify-center", d.month_caption),
        caption_label: cn("text-sm font-semibold text-heading", d.caption_label),
        month_grid: cn("border-collapse", d.month_grid),
        weekdays: cn("flex", d.weekdays),
        weekday: cn("w-8 text-center text-[11px] font-medium text-muted-foreground", d.weekday),
        week: cn("mt-0.5 flex", d.week),
        day: cn("relative size-8 p-0 text-center", d.day),
        day_button: cn(
          "inline-flex size-8 items-center justify-center rounded-md text-sm tabular-nums text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
          d.day_button
        ),
        today: cn("[&>button]:font-semibold [&>button]:ring-1 [&>button]:ring-primary-solid/60", d.today),
        selected: cn("[&>button]:bg-primary-solid [&>button]:text-primary-solid-foreground [&>button]:hover:bg-primary-hover", d.selected),
        range_start: cn("rounded-l-md bg-accent", d.range_start),
        range_middle: cn("bg-accent [&>button]:bg-transparent! [&>button]:text-accent-foreground! [&>button]:hover:bg-muted!", d.range_middle),
        range_end: cn("rounded-r-md bg-accent", d.range_end),
        outside: cn("[&>button]:text-muted-foreground/60", d.outside),
        disabled: cn("[&>button]:pointer-events-none [&>button]:text-muted-foreground/40", d.disabled),
        hidden: cn("invisible", d.hidden),
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, className: c }) => (orientation === "left" ? <ChevronLeft className={cn("size-4", c)} /> : <ChevronRight className={cn("size-4", c)} />),
      }}
      {...props}
    />
  )
}

export { Calendar }
