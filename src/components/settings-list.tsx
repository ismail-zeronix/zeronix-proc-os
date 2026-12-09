"use client";

import { BookOpen, ChevronDown, FileText, Landmark, ListTree, Percent, Scale, Search, SlidersHorizontal, Tags, Boxes, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const ICONS: Record<string, LucideIcon> = { "invoice-text": FileText, stock: Boxes, vat: Percent, "tax-codes": Tags, bank: Landmark, "default-accounts": ListTree, books: BookOpen, opening: Scale };

/** A short settings menu: one row per page with its icon, and a find box. On phones it folds behind the page's name. */
export function SettingsList({ label, items }: { label: string; items: { key: string; label: string; hint: string; href: string }[] }) {
  const path = usePathname();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const needle = q.trim().toLowerCase();
  const shown = items.filter((i) => !needle || `${i.label} ${i.hint}`.toLowerCase().includes(needle));
  return (
    <nav aria-label={label} className="min-w-0 rounded-xl border bg-card md:sticky md:top-[calc(var(--header-h)+0.75rem)] md:max-h-[calc(100svh-var(--header-h)-2rem)] md:overflow-y-auto">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-sm font-medium md:hidden">
        {items.find((i) => i.href === path)?.label ?? label}
        <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <div className={`${open ? "block" : "hidden"} p-2 md:block`}>
        <label className="mb-2 flex items-center gap-1.5 rounded-md border px-2">
          <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a setting" aria-label="Find a setting" className="h-8 w-full min-w-0 bg-transparent text-base outline-none md:text-sm" />
        </label>
        <ul className="grid gap-0.5">
          {shown.map((i) => {
            const Icon = ICONS[i.key] ?? SlidersHorizontal;
            const here = i.href === path;
            return (
              <li key={i.key}>
                <Link
                  href={i.href}
                  title={i.hint}
                  aria-current={here ? "page" : undefined}
                  onClick={() => {
                    setOpen(false);
                    setQ("");
                  }}
                  className={`flex min-h-11 items-center gap-2.5 rounded-lg px-2.5 text-sm md:min-h-9 ${here ? "bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  <span className="min-w-0 truncate">{i.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        {!shown.length && <p className="px-2 py-3 text-center text-xs text-muted-foreground">Nothing by that name.</p>}
      </div>
    </nav>
  );
}
