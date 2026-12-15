"use client";

import { ChevronsUpDown, X } from "lucide-react";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Pick several from a long list (categories, brands, tags): the picks as removable chips, and a searchable list in a
 * popover to add or remove more.
 */
export function MultiPick({ id, value, options, onChange, placeholder }: { id: string; value: string[]; options: { value: string; label: string }[]; onChange: (v: string[]) => void; placeholder: string }) {
  const label = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className="grid gap-1.5">
      <Popover>
        <PopoverTrigger id={id} className="flex h-8 w-full items-center justify-between gap-2 rounded-md border bg-transparent px-2.5 text-left text-sm text-muted-foreground outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50">
          <span className="truncate">{value.length ? `${value.length} picked` : placeholder}</span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-60" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-0">
          <Command>
            <CommandInput placeholder="Search…" />
            <CommandList>
              <CommandEmpty>Nothing found.</CommandEmpty>
              {options.map((o) => (
                <CommandItem key={o.value} value={`${o.label} ${o.value}`} data-checked={value.includes(o.value)} onSelect={() => toggle(o.value)}>
                  {o.label}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {value.map((v) => (
            <span key={v} className="inline-flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 pr-1 pl-2 text-xs">
              {label(v)}
              <button type="button" onClick={() => toggle(v)} className="rounded-full p-0.5 hover:bg-muted" aria-label={`Remove ${label(v)}`}>
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
