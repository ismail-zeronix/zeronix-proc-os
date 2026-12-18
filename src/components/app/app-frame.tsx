"use client";

import { Menu, PanelLeft, Plus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { MenuEntry } from "@/modules/menu";
import { SideMenu } from "./side-menu";

export interface NewAction {
  label: string;
  href: string;
  icon?: LucideIcon;
}

export interface PhonePage {
  label: string;
  href: string;
  icon: LucideIcon;
}

/** Read by the server on the next visit, so the menu does not jump while the page loads. */
function keepFolded(f: boolean) {
  document.cookie = `menu_folded=${f ? 1 : 0};path=/;max-age=31536000;samesite=lax`;
}

/**
 * The frame round every signed-in page: the menu, the bar on top and, on phones, the bar at the bottom. `--frame-top`
 * (set on the root element) leaves room for a strip above it: a support visit, an announcement.
 */
export function AppFrame({ product, company, entries, bottom, current, newActions = [], right, search, alerts, defaultFolded = false, tabs, menuDot = false, sidebar, phoneMenu: phoneSheet, children }: { product: string; company?: string; entries: MenuEntry[]; bottom?: MenuEntry[]; current: string; /** What "+ New" offers: only what this person may make. */ newActions?: NewAction[]; /** Right end of the top bar: alerts, the person. */ right?: React.ReactNode; /** The search field of the top bar. */ search?: React.ReactNode; /** The Alerts button of the phone bar (PhoneTab). */ alerts?: React.ReactNode; defaultFolded?: boolean; /** Something unread behind the phone's Menu button. */ menuDot?: boolean; /** The first two buttons on phones: home, and where this person works most. */ tabs: [PhonePage, PhonePage]; /** A menu of the caller's own in place of the plain list (the company's rail and panel), with its widths. */ sidebar?: { render: (folded: boolean, fold: (f: boolean) => void) => React.ReactNode; open: string; folded: string }; /** The phone's menu sheet in place of the plain list. */ phoneMenu?: (close: () => void) => React.ReactNode; children: React.ReactNode }) {
  const [folded, setFolded] = useState(defaultFolded);
  const [phoneMenu, setPhoneMenu] = useState(false);
  const fold = (f: boolean) => {
    setFolded(f);
    keepFolded(f);
  };
  const newItems = newActions.map((a) => (
    <DropdownMenuItem key={a.href} render={<Link href={a.href} />}>
      {a.icon && <a.icon />} {a.label}
    </DropdownMenuItem>
  ));
  return (
    <div className="flex min-h-[calc(100svh-var(--frame-top,0px))] w-full">
      <aside className={`sticky top-(--frame-top,0px) hidden h-[calc(100svh-var(--frame-top,0px))] shrink-0 transition-[width] duration-200 md:block ${sidebar ? (folded ? sidebar.folded : sidebar.open) : folded ? "w-12" : "w-[12.5rem]"}`}>
        {sidebar ? sidebar.render(folded, fold) :<SideMenu product={product} company={company} entries={entries} bottom={bottom} current={current} folded={folded} />}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-(--frame-top,0px) z-30 flex h-(--header-h) items-center gap-1.5 border-b bg-card px-3 pt-[env(safe-area-inset-top)]">
          {/* a menu of the caller's own carries its fold button */}
          {!sidebar && (
            <Button variant="ghost" size="icon" aria-label={folded ? "Show the menu" : "Fold the menu"} title={folded ? "Show the menu" : "Fold the menu"} aria-pressed={folded} onClick={() => fold(!folded)} className="max-md:hidden">
              <PanelLeft className="rtl:rotate-180" />
            </Button>
          )}
          {/* the company's menu has its own search; the dialog itself stays mounted here */}
          <div className={sidebar ? "contents md:[&>button]:hidden" : "contents"}>{search}</div>
          <div className="ms-auto flex items-center gap-1">
            {newActions.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" className="me-1 max-md:hidden" />}>
                  <Plus /> New
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  {newItems}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {right}
          </div>
        </header>
        {/* the last row of a page stays clear of the round chat button (desktop) and of the bottom bar (phones) */}
        <main className="min-w-0 flex-1 xl:[:root:has([data-browse-panel])_&]:pe-[26rem]">
          <div className="mx-auto w-full max-w-[1800px] min-w-0 p-3 pb-[calc(var(--mobile-nav-h)+1rem)] md:p-4 md:pb-20">{children}</div>
        </main>
      </div>

      <nav aria-label="Main" data-mobile-nav className="fixed inset-x-0 bottom-0 z-40 grid h-[calc(3.5rem+env(safe-area-inset-bottom))] grid-cols-5 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        {tabs.map((t) => (
          <PhoneTab key={t.href} href={t.href} icon={t.icon} label={t.label} on={current === t.href} />
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger disabled={!newActions.length} render={<button type="button" aria-label="New" className="grid place-items-center outline-none disabled:opacity-40" />}>
            <span className="grid size-10 place-items-center rounded-full bg-primary-solid text-primary-solid-foreground">
              <Plus className="size-5" />
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="center" className="w-48">
            {newItems}
          </DropdownMenuContent>
        </DropdownMenu>
        {alerts}
        <PhoneTab icon={Menu} label="Menu" dot={menuDot} onClick={() => setPhoneMenu(true)} />
      </nav>
      <Sheet open={phoneMenu} onOpenChange={setPhoneMenu}>
        <SheetContent side="left" showCloseButton={false} className={`gap-0 border-0 p-0 pt-[env(safe-area-inset-top)] ${phoneSheet ? "w-80! bg-card" : "w-64! bg-sidebar"}`}>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          {phoneSheet ? phoneSheet(() => setPhoneMenu(false)) : <SideMenu product={product} company={company} entries={entries} bottom={bottom} current={current} onGo={() => setPhoneMenu(false)} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** One button of the phone bar. */
export function PhoneTab({ href, icon: Icon, label, on = false, count = 0, dot = false, onClick }: { href?: string; icon: LucideIcon; label: string; on?: boolean; count?: number; dot?: boolean; onClick?: () => void }) {
  const look = `flex flex-col items-center justify-center gap-0.5 text-[11px] outline-none focus-visible:bg-muted ${on ? "font-medium text-primary" : "text-muted-foreground"}`;
  const inside = (
    <>
      <span className="relative">
        <Icon className="size-5" />
        {count > 0 && <span className="absolute -end-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white">{count > 99 ? "99+" : count}</span>}
        {dot && !count && <span className="absolute -end-0.5 -top-0.5 size-2 rounded-full bg-danger" />}
      </span>
      {label}
    </>
  );
  return href ? (
    <Link href={href} aria-current={on ? "page" : undefined} className={look}>
      {inside}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={look}>
      {inside}
    </button>
  );
}
