"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BrandMark } from "@/components/brand/graphics";
import type { MenuEntry } from "@/modules/menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const isOn = (current: string, p: { href?: string; also?: readonly string[] }) => [p.href, ...(p.also ?? [])].some((h) => !!h && (current === h || current.startsWith(`${h}/`)));

/**
 * The one menu of the product, in the dark sidebar, with words. It is given only what this person has (the caller works
 * that out), so it never decides anything itself. Every page is one click away: groups stand open until the person
 * closes them. Folded, it shows icons, and a group opens beside its icon.
 */
export function SideMenu({ product, company, entries, bottom = [], current, folded = false, onGo }: { product: string; company?: string; entries: MenuEntry[]; /** Kept at the foot of the menu (Settings). */ bottom?: MenuEntry[]; current: string; folded?: boolean; /** After choosing a page (closes the menu on phones). */ onGo?: () => void }) {
  const [closed, setClosed] = useState<Record<string, boolean>>({});

  const row = "flex w-full items-center gap-2 rounded-md text-[0.8125rem] outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring [&_svg]:shrink-0";
  const tone = (on: boolean) => (on ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground shadow-[inset_3px_0_0_var(--sidebar-indicator)] rtl:shadow-[inset_-3px_0_0_var(--sidebar-indicator)] [&>svg]:text-sidebar-indicator" : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground");
  const count = (n?: number, hint?: string) => !!n && <span title={hint} className="ms-auto rounded-full bg-sidebar-accent px-1.5 text-[0.6875rem] font-medium text-sidebar-accent-foreground tabular-nums">{n}</span>;

  const entry = (e: MenuEntry) => {
    const Icon = e.icon;
    const inside = !!e.pages?.some((p) => isOn(current, p));
    if (!e.pages) {
      const on = !!e.href && (e.exact ? current === e.href : isOn(current, e));
      return (
        <li key={e.key}>
          <Link href={e.href ?? "#"} onClick={onGo} title={folded ? e.label : undefined} aria-current={on ? "page" : undefined} className={`${row} ${tone(on)} ${folded ? "size-8 justify-center" : "h-7 px-2 max-md:h-10"}`}>
            <Icon className="size-4" />
            <span className={folded ? "sr-only" : "truncate"}>{e.label}</span>
            {!folded && count(e.badge, e.hint)}
          </Link>
        </li>
      );
    }
    if (folded)
      return (
        <li key={e.key}>
          <DropdownMenu>
            <DropdownMenuTrigger render={<button type="button" title={e.label} aria-label={e.label} className={`${row} size-8 justify-center ${tone(inside)}`} />}>
              <Icon className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent side="inline-end" align="start" className="w-44">
              <DropdownMenuGroup>
                <DropdownMenuLabel>{e.label}</DropdownMenuLabel>
                {e.pages.map((p) => (
                  <DropdownMenuItem key={p.href} render={<Link href={p.href} title={p.hint} />}>
                    {p.label}
                    {!!p.badge && <span className="ms-auto text-xs text-danger-fg tabular-nums">{p.badge}</span>}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </li>
      );
    const open = !closed[e.key];
    return (
      <li key={e.key} className="mt-1.5">
        <button type="button" aria-expanded={open} onClick={() => setClosed({ ...closed, [e.key]: open })} className={`${row} h-7 px-2 font-medium max-md:h-10 ${inside ? "text-sidebar-accent-foreground" : "text-sidebar-foreground"} hover:text-sidebar-accent-foreground`}>
          <Icon className="size-4" />
          <span className="truncate">{e.label}</span>
          {!open && count(e.pages.reduce((s, p) => s + (p.badge ?? 0), 0))}
          <ChevronDown className={`size-3.5 opacity-60 transition-transform ${open || !e.pages.some((p) => p.badge) ? "ms-auto" : ""} ${open ? "" : "-rotate-90 rtl:rotate-90"}`} />
        </button>
        {open && (
          <ul className="grid gap-px">
            {e.pages.map((p) => {
              const on = isOn(current, p);
              return (
                <li key={p.href}>
                  <Link href={p.href} onClick={onGo} aria-current={on ? "page" : undefined} className={`${row} h-7 ps-8 pe-2 max-md:h-10 ${tone(on)}`}>
                    <span className="truncate">{p.label}</span>
                    {count(p.badge, p.hint)}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div data-sidebar="sidebar" className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className={`flex h-12 shrink-0 items-center gap-2 ${folded ? "justify-center" : "px-3"}`}>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-accent text-sidebar-accent-foreground">
          <BrandMark className="size-[1.125rem]" accent="var(--sidebar-indicator)" />
        </span>
        {!folded && (
          <span className="min-w-0 leading-tight">
            <span className="brand-heading block truncate text-sm font-semibold text-sidebar-accent-foreground!">{product}</span>
            {company && <span className="block truncate text-[0.6875rem] text-sidebar-foreground">{company}</span>}
          </span>
        )}
      </div>
      <nav aria-label="Menu" className="min-h-0 flex-1 overflow-y-auto px-2 pt-1 pb-3 [scrollbar-color:var(--sidebar-accent)_transparent] [scrollbar-width:thin]">
        <ul className={`grid gap-px ${folded ? "gap-y-1" : ""}`}>{entries.map(entry)}</ul>
      </nav>
      {bottom.length > 0 && <ul className="border-t border-sidebar-border px-2 py-2">{bottom.map(entry)}</ul>}
    </div>
  );
}
