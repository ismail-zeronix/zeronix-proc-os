"use client";

import { Menu, MessageCircle, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PhoneTab, type PhonePage } from "@/components/app/app-frame";
import { useChatStore } from "@/components/chat/chat-store";
import { HelpPanel } from "@/components/help/help-panel";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { NavApp } from "@/modules/nav";
import { tabOn } from "@/modules/nav";
import { ShellMenu, type ShellMenuData } from "./shell-menu";

export interface ShellAction {
  label: string;
  href: string;
  icon?: React.ComponentType<{ className?: string }>;
}

/** Read by the server on the next visit, so the menu does not jump while the page loads. */
function keepFolded(f: boolean) {
  document.cookie = `menu_folded=${f ? 1 : 0};path=/;max-age=31536000;samesite=lax`;
}

/**
 * The layout of every company page: one menu of apps on the left (folds to icons), and a header that names the app with its pages as
 * tabs, then search, + New, chat, alerts and the person. Each control is in one place only. Where the
 * header has no room for the tabs (under 1360 px) they stand in a row of their own below it. Phones keep the bottom bar.
 */
export function ShellFrame({
  menu,
  app,
  path,
  folded: startFolded,
  newActions,
  search,
  bell,
  clock,
  user,
  chat,
  tabs,
  alerts,
  help,
  children,
}: {
  menu: ShellMenuData;
  app?: NavApp;
  path: string;
  folded: boolean;
  newActions: ShellAction[];
  search: React.ReactNode;
  bell: React.ReactNode;
  clock?: React.ReactNode;
  user: React.ReactNode;
  /** Unread messages, or null where the company has no team chat. */
  chat: number | null;
  tabs: [PhonePage, PhonePage];
  alerts: React.ReactNode;
  /** Where Help writes to. */
  help: string;
  children: React.ReactNode;
}) {
  const [folded, setFolded] = useState(startFolded);
  const [phoneMenu, setPhoneMenu] = useState(false);
  const [helping, setHelping] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement | null;
      if (e.key !== "?" || e.ctrlKey || e.metaKey || /^(input|textarea|select)$/i.test(at?.tagName ?? "") || at?.isContentEditable) return;
      e.preventDefault();
      setHelping((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const toggleChat = useChatStore((s) => s.toggle);
  const fold = () => {
    setFolded(!folded);
    keepFolded(!folded);
  };
  const newItems = newActions.map((a) => (
    <DropdownMenuItem key={a.href} render={<Link href={a.href} />}>
      {a.icon && <a.icon />} {a.label}
    </DropdownMenuItem>
  ));
  return (
      <div className="flex min-h-[calc(100svh-var(--frame-top,0px))] w-full">
        <aside className={`sticky top-(--frame-top,0px) hidden h-[calc(100svh-var(--frame-top,0px))] shrink-0 border-e bg-card transition-[width] duration-200 md:block ${folded ? "w-[4.25rem]" : "w-60"}`}>
          <ShellMenu d={menu} folded={folded} onFold={fold} onHelp={() => setHelping(true)} />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-(--frame-top,0px) z-30 flex min-h-(--header-h) items-center gap-4 border-b bg-card px-3 pt-[env(safe-area-inset-top)] md:px-4">
            {app && app.key !== "home" && <AppTitle app={app} path={path} />}
            <div className="ms-auto flex shrink-0 items-center gap-1">
              {/* a field on wide screens; below 1536 px an icon, so the app's tabs keep their room */}
              <div className="flex 2xl:w-64 max-2xl:[&>button]:size-9 max-2xl:[&>button]:flex-none max-2xl:[&>button]:justify-center max-2xl:[&>button]:border-0 max-2xl:[&>button]:bg-transparent max-2xl:[&>button]:px-0 max-2xl:[&>button>span]:hidden max-2xl:[&>button>kbd]:hidden! [&>button]:w-full">{search}</div>
              {newActions.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button className="ms-1 max-md:hidden" />}>
                    <Plus /> New
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    {newItems}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              {clock}
              {chat !== null && (
                <Button variant="ghost" size="icon" className="relative max-md:hidden" onClick={toggleChat} aria-label={chat ? `Team chat, ${chat} unread` : "Team chat"} title="Team chat (Alt+C)">
                  <MessageCircle />
                  {chat > 0 && <span className="absolute end-1.5 top-1.5 size-2 rounded-full bg-danger" />}
                </Button>
              )}
              <span className="contents max-md:hidden">{bell}</span>
              {user}
            </div>
          </header>
          {app && app.tabs.length > 0 && <AppTabs app={app} path={path} className="h-10 shrink-0 border-b bg-card px-3 min-[1360px]:hidden md:px-4" />}
          <main className="min-w-0 flex-1 xl:[:root:has([data-browse-panel])_&]:pe-[26rem]">
            <div className="mx-auto w-full max-w-[1800px] min-w-0 p-3 pb-[calc(var(--mobile-nav-h)+1rem)] md:p-4 md:pb-8">{children}</div>
          </main>
        </div>

        <nav aria-label="Main" data-mobile-nav className="fixed inset-x-0 bottom-0 z-40 grid h-[calc(3.5rem+env(safe-area-inset-bottom))] grid-cols-5 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
          {tabs.map((t) => (
            <PhoneTab key={t.href} href={t.href} icon={t.icon} label={t.label} on={path === t.href} />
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
          <PhoneTab icon={Menu} label="Menu" dot={!!chat} onClick={() => setPhoneMenu(true)} />
        </nav>
        <Sheet open={phoneMenu} onOpenChange={setPhoneMenu}>
          <SheetContent side="left" showCloseButton={false} className="w-72! gap-0 border-0 bg-card p-0 pt-[env(safe-area-inset-top)]">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <ShellMenu d={menu} folded={false} chat={chat} onGo={() => setPhoneMenu(false)} onHelp={() => setHelping(true)} />
          </SheetContent>
        </Sheet>
        <HelpPanel open={helping} onClose={() => setHelping(false)} path={path} email={help} />
      </div>
  );
}

/** The app's name and its pages as tabs, on the header's own row. */
function AppTitle({ app, path }: { app: NavApp; path: string }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-4">
      <Link href={app.href} className="flex shrink-0 items-center gap-2 rounded-md font-semibold text-heading outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="grid size-7 place-items-center rounded-md" style={{ background: `var(--app-${app.tint}-tint)`, color: `var(--app-${app.tint})` }}>
          <app.icon className="size-4" aria-hidden />
        </span>
        {app.label}
      </Link>
      {app.tabs.length > 0 && <AppTabs app={app} path={path} className="-mb-px min-w-0 self-stretch max-[1360px]:hidden" />}
    </div>
  );
}

/** The pages of the app the person is in. Where they do not all fit the row scrolls, with the open page in view. */
function AppTabs({ app, path, className }: { app: NavApp; path: string; className: string }) {
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const on = row.current?.querySelector<HTMLElement>("[aria-current]");
    if (row.current && on) row.current.scrollLeft = on.offsetLeft - (row.current.clientWidth - on.clientWidth) / 2;
  }, [path]);
  return (
    <nav ref={row} aria-label={`${app.label} pages`} className={`relative flex gap-3.5 overflow-x-auto 2xl:gap-5 [scrollbar-width:none] ${className}`}>
      {app.tabs.map((t) => {
        const on = tabOn(t, path);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={`flex shrink-0 items-center border-b-2 px-0.5 text-sm outline-none focus-visible:text-heading ${on ? "border-primary font-semibold text-heading" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
