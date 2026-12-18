"use client";

import { Bell, ChevronRight, House, LayoutGrid, PanelLeftClose, PanelLeftOpen, Plus, Search, SquareCheckBig, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AppIcon } from "@/components/app/app-icon";
import { BrandMark } from "@/components/brand/graphics";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { PlanCard } from "@/lib/plan-card";
import { appOf, type MenuEntry } from "@/modules/menu";
import { PlanBox, RailFoot } from "./foot";
import { entryOn, isOn, tintStyle } from "./nav-bits";

export interface NewLink {
  label: string;
  href: string;
  icon?: LucideIcon;
}

/** Everything the company's menu shows, worked out by the frame for this person (rights and features). */
export interface SidebarData {
  product: string;
  company: string;
  entries: MenuEntry[];
  /** Settings, when this person may open it. */
  settings: MenuEntry[];
  current: string;
  /** What this person may make inside each app. */
  creates: (app: string) => NewLink[];
  /** Unread notifications. */
  alerts: number;
  plan: PlanCard | null;
  help: string;
}

/** Opens the search dialog of the top bar (frame/search.tsx listens for it). */
const openSearch = () => window.dispatchEvent(new Event("zx:search"));

/** Apps that sit in the rail as tools, so the panel's list leaves them out (the phone has no rail and keeps them). */
const RAIL_APPS = new Set(["chat", "files"]);
/** Apps the panel shows above the list. */
const TOP_APPS = new Set(["home", "tasks"]);

const HOME_ABOUT = "Your day at a glance";

const count = (n: number) => (n > 99 ? "99+" : String(n));

/* ───────────────────────── All apps ───────────────────────── */

/** The apps as tiles with a line about each: the launcher behind "All apps", and the phone's menu. */
function AppTiles({ entries, current, cols, item, onGo }: { entries: MenuEntry[]; current: string; cols: string; /** Inside a menu, so arrow keys move between them. */ item?: boolean; onGo?: () => void }) {
  return (
    <div className={`grid gap-1 ${cols}`}>
      {entries.map((e) => {
        const on = entryOn(current, e);
        const inside = (
          <>
            <AppIcon tint={e.tint ?? "admin"} icon={e.icon} className="size-9 rounded-xl" iconClassName="size-[1.125rem]">
              {!!e.badge && <span className="absolute -end-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white ring-2 ring-popover">{count(e.badge)}</span>}
            </AppIcon>
            <span className="grid min-w-0 gap-0.5 text-start">
              <span className="truncate text-sm font-medium text-foreground">{e.label}</span>
              <span className="truncate text-xs text-muted-foreground">{e.key === "home" ? HOME_ABOUT : e.about}</span>
            </span>
          </>
        );
        const look = `flex items-center gap-2.5 rounded-lg p-2 outline-none ${on ? "bg-selected" : "hover:bg-muted data-highlighted:bg-muted"}`;
        return item ? (
          <DropdownMenuItem key={e.key} render={<Link href={e.href ?? "/"} onClick={onGo} />} className={look}>
            {inside}
          </DropdownMenuItem>
        ) : (
          <Link key={e.key} href={e.href ?? "/"} onClick={onGo} aria-current={on ? "page" : undefined} className={`${look} focus-visible:ring-2 focus-visible:ring-ring/50`}>
            {inside}
          </Link>
        );
      })}
    </div>
  );
}

/** "All apps" on top of the rail: hovering (or a click) opens every app this person may use, with a line about each. */
function AllApps({ d }: { d: SidebarData }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger openOnHover delay={80} closeDelay={200} aria-label="All apps" title="All apps" className={`${RAIL_BTN} text-muted-foreground data-popup-open:bg-card data-popup-open:text-foreground data-popup-open:shadow-xs`}>
        <LayoutGrid className="size-[1.125rem]" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="inline-end" align="start" sideOffset={8} className="w-[36rem] max-w-[calc(100vw-5rem)] p-2">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-baseline justify-between px-2 pt-1 pb-2">
            <span className="text-sm font-semibold text-foreground">All apps</span>
            <span className="truncate text-xs font-normal">{d.company}</span>
          </DropdownMenuLabel>
          <AppTiles entries={[...d.entries, ...d.settings]} current={d.current} cols="grid-cols-3" item />
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ───────────────────────── The rail ───────────────────────── */

const RAIL_BTN = "relative grid size-9 place-items-center rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50";
const railLook = (on: boolean) => `${RAIL_BTN} ${on ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:bg-card hover:text-foreground"}`;

function RailLink({ href, label, icon: Icon, on, dot }: { href: string; label: string; icon: LucideIcon; on: boolean; dot?: boolean }) {
  return (
    <Link href={href} aria-label={label} title={label} aria-current={on ? "page" : undefined} className={railLook(on)}>
      <Icon className="size-[1.125rem]" strokeWidth={on ? 2.1 : 1.75} aria-hidden />
      {dot && <span className="absolute end-1.5 top-1.5 size-2 rounded-full bg-danger ring-2 ring-surface-sunken" />}
    </Link>
  );
}

/** The thin rail: the mark, All apps, search and the tools used from anywhere (alerts, chat, files); the small buttons at its foot. */
function Rail({ d }: { d: SidebarData }) {
  const tools = d.entries.filter((e) => RAIL_APPS.has(e.key));
  return (
    <div className="flex h-full w-12 shrink-0 flex-col items-center border-e bg-surface-sunken">
      <Link href="/" aria-label="Home" className="grid h-(--header-h) shrink-0 place-items-center outline-none">
        <span className="grid size-8 place-items-center rounded-lg bg-sidebar text-sidebar-accent-foreground">
          <BrandMark className="size-4" accent="var(--sidebar-indicator)" />
        </span>
      </Link>
      <nav aria-label="Tools" className="grid min-h-0 w-full flex-1 content-start justify-items-center gap-1 overflow-y-auto py-2 [scrollbar-width:none]">
        <AllApps d={d} />
        <button type="button" onClick={openSearch} aria-label="Search" title="Search (/)" className={railLook(false)}>
          <Search className="size-[1.125rem]" strokeWidth={1.75} />
        </button>
        <RailLink href="/notifications" label={d.alerts ? `Notifications: ${d.alerts} unread` : "Notifications"} icon={Bell} on={isOn(d.current, { href: "/notifications" })} dot={d.alerts > 0} />
        {tools.map((e) => (
          <RailLink key={e.key} href={e.href ?? "/"} label={e.badge ? `${e.label}: ${e.hint ?? e.badge}` : e.label} icon={e.icon} on={entryOn(d.current, e)} dot={!!e.badge} />
        ))}
      </nav>
      <div className="w-full shrink-0 py-2">
        <RailFoot settings={d.settings.length > 0} current={d.current} help={d.help} />
      </div>
    </div>
  );
}

/* ───────────────────────── The panel ───────────────────────── */

const ROW = "flex h-8 items-center gap-2.5 rounded-lg px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 max-md:h-10";
const rowLook = (on: boolean) => `${ROW} ${on ? "bg-muted font-medium text-foreground" : "text-foreground/80 hover:bg-muted hover:text-foreground"}`;

/** A late or waiting count beside a row; plain grey when it is only a number. */
function Count({ n, title, late = true }: { n?: number; title?: string; late?: boolean }) {
  if (!n) return null;
  return (
    <span title={title} className={`ms-auto shrink-0 text-[0.6875rem] font-medium tabular-nums ${late ? "text-danger-fg" : "text-muted-foreground"}`}>
      {count(n)}
    </span>
  );
}

/** "+" on a row: one thing to make goes straight there, more open a small list. Shown on hover, always on phones. */
function MakeButton({ creates, label, onGo }: { creates: NewLink[]; label: string; onGo?: () => void }) {
  if (!creates.length) return null;
  const look = "grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-card hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50 data-popup-open:opacity-100 md:opacity-0 md:group-hover:opacity-100";
  if (creates.length === 1)
    return (
      <Link href={creates[0].href} onClick={onGo} aria-label={`New ${creates[0].label.toLowerCase()}`} title={`New ${creates[0].label.toLowerCase()}`} className={look}>
        <Plus className="size-3.5" />
      </Link>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`Make in ${label}`} title="New" className={look}>
        <Plus className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="inline-end" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>New in {label}</DropdownMenuLabel>
          {creates.map((c) => (
            <DropdownMenuItem key={c.href} render={<Link href={c.href} onClick={onGo} />}>
              {c.icon && <c.icon />}
              {c.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Home and My tasks, above the apps. */
function TopRow({ href, label, icon: Icon, on, badge, hint, creates = [], onGo }: { href: string; label: string; icon: LucideIcon; on: boolean; badge?: number; hint?: string; creates?: NewLink[]; onGo?: () => void }) {
  return (
    <li className="group relative">
      <Link href={href} onClick={onGo} aria-current={on ? "page" : undefined} className={`${rowLook(on)} ${creates.length ? "pe-9" : ""}`}>
        <Icon className={`size-4 shrink-0 ${on ? "text-foreground" : "text-muted-foreground"}`} strokeWidth={on ? 2.1 : 1.75} aria-hidden />
        <span className="truncate">{label}</span>
        <Count n={badge} title={hint} />
      </Link>
      <span className="absolute end-1 top-1/2 -translate-y-1/2">
        <MakeButton creates={creates} label={label} onGo={onGo} />
      </span>
    </li>
  );
}

/**
 * One app in the list: its coloured icon, name and count. An app with pages opens and closes on a click and shows its
 * pages under it on a guide line (the app the person is in starts open); an app of one page is a plain link.
 */
function AppRow({ e, current, open, toggle, creates, onGo }: { e: MenuEntry; current: string; open: boolean; toggle: () => void; creates: NewLink[]; onGo?: () => void }) {
  const on = entryOn(current, e);
  const icon = <AppIcon tint={e.tint ?? "admin"} icon={e.icon} className="size-5 rounded-md" iconClassName="size-3" />;
  const pad = creates.length ? "pe-9" : "";
  return (
    <li style={tintStyle(e.tint)}>
      <div className="group relative">
        {e.pages ? (
          <button type="button" onClick={toggle} aria-expanded={open} className={`${ROW} w-full text-foreground/80 hover:bg-muted hover:text-foreground ${on ? "font-medium text-foreground" : ""}`}>
            {icon}
            <span className="truncate">{e.label}</span>
            <span className="ms-auto flex shrink-0 items-center gap-2.5">
              <Count n={open ? 0 : e.badge} title={e.hint} />
              {/* room for "+" */}
              {creates.length > 0 && <span className="w-6" aria-hidden />}
              <ChevronRight className={`size-3.5 text-muted-foreground transition-transform rtl:rotate-180 ${open ? "rotate-90 rtl:rotate-90" : ""}`} aria-hidden />
            </span>
          </button>
        ) : (
          <Link href={e.href ?? "/"} onClick={onGo} aria-current={on ? "page" : undefined} title={e.hint} className={`${rowLook(on)} ${pad}`}>
            {icon}
            <span className="truncate">{e.label}</span>
            <Count n={e.badge} title={e.hint} />
          </Link>
        )}
        <span className={`absolute top-1/2 -translate-y-1/2 ${e.pages ? "end-8" : "end-1"}`}>
          <MakeButton creates={creates} label={e.label} onGo={onGo} />
        </span>
      </div>
      {e.pages && open && (
        <ul className="ms-[1.0625rem] mt-0.5 mb-1 grid gap-0.5 border-s ps-2">
          {e.pages.map((p) => {
            const here = isOn(current, p);
            return (
              <li key={p.href}>
                <Link href={p.href} onClick={onGo} aria-current={here ? "page" : undefined} title={p.hint} className={`flex h-7 items-center gap-2 rounded-md px-2 text-[0.8125rem] outline-none focus-visible:ring-2 focus-visible:ring-ring/50 max-md:h-9 ${here ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
                  <span className="truncate">{p.label}</span>
                  <Count n={p.badge} title={p.hint} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

function Heading({ children }: { children: string }) {
  return <h3 className="px-2 pb-1 text-[0.6875rem] font-medium tracking-wide text-muted-foreground uppercase">{children}</h3>;
}

/** Home, My tasks and the apps; on the phone also chat and files, which the rail holds on a computer. */
function PanelList({ d, phone = false, onGo }: { d: SidebarData; phone?: boolean; onGo?: () => void }) {
  const here = appOf(d.entries, d.current);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const isOpen = (key: string) => toggled[key] ?? key === here?.key;
  const tasks = d.entries.find((e) => e.key === "tasks");
  const apps = d.entries.filter((e) => !TOP_APPS.has(e.key) && (phone || !RAIL_APPS.has(e.key)));
  return (
    <>
      <ul className="grid gap-0.5">
        <TopRow href="/" label="Home" icon={House} on={d.current === "/"} onGo={onGo} />
        {tasks && <TopRow href={tasks.href ?? "/tasks"} label="My tasks" icon={SquareCheckBig} on={entryOn(d.current, tasks)} badge={tasks.badge} hint={tasks.hint} creates={d.creates("tasks")} onGo={onGo} />}
        {phone && <TopRow href="/notifications" label="Notifications" icon={Bell} on={isOn(d.current, { href: "/notifications" })} badge={d.alerts} onGo={onGo} />}
      </ul>
      {apps.length > 0 && (
        <section>
          <Heading>Apps</Heading>
          <ul className="grid gap-0.5">
            {apps.map((e) => (
              <AppRow key={e.key} e={e} current={d.current} open={isOpen(e.key)} toggle={() => setToggled((t) => ({ ...t, [e.key]: !isOpen(e.key) }))} creates={d.creates(e.key)} onGo={onGo} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function CommandBox({ onGo }: { onGo?: () => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        onGo?.();
        openSearch();
      }}
      className="flex h-8 w-full items-center gap-2 rounded-lg border bg-card px-2.5 text-sm text-muted-foreground shadow-xs outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 max-md:h-10"
    >
      <Search className="size-4 shrink-0" />
      <span className="truncate">Search</span>
      <kbd className="ms-auto rounded border bg-surface-sunken px-1.5 font-mono text-[0.6875rem]">/</kbd>
    </button>
  );
}

/** The company's name at the top of the panel. */
function CompanyName({ d }: { d: SidebarData }) {
  return (
    <span className="grid min-w-0 flex-1 leading-tight">
      <span className="truncate text-sm font-semibold">{d.company}</span>
      <span className="truncate text-xs text-muted-foreground">{d.product}</span>
    </span>
  );
}

/* ───────────────────────── Folded ───────────────────────── */

const COL_BTN = "relative grid size-9 place-items-center rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50";

/** One app in the folded column: a click opens the app; hovering one with pages shows them beside it. */
function FoldedApp({ e, current }: { e: MenuEntry; current: string }) {
  const [open, setOpen] = useState(false);
  const on = entryOn(current, e);
  const look = `${COL_BTN} ${on ? "bg-muted" : "hover:bg-muted"}`;
  const inside = (
    <AppIcon tint={e.tint ?? "admin"} icon={e.icon} className="size-6 rounded-md" iconClassName="size-3.5">
      {!!e.badge && <span className="absolute -end-1 -top-1 size-2 rounded-full bg-danger ring-2 ring-card" />}
    </AppIcon>
  );
  if (!e.pages)
    return (
      <Link href={e.href ?? "/"} aria-label={e.label} title={e.badge ? `${e.label}: ${e.hint ?? e.badge}` : e.label} aria-current={on ? "page" : undefined} className={look}>
        {inside}
      </Link>
    );
  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next, details) => {
        // a click goes to the app; hovering shows its pages
        if (next && details.reason === "trigger-press") return;
        setOpen(next);
      }}
    >
      <DropdownMenuTrigger openOnHover delay={100} closeDelay={150} nativeButton={false} aria-label={e.label} render={<Link href={e.href ?? "/"} aria-current={on ? "page" : undefined} className={look} />}>
        {inside}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="inline-end" align="start" sideOffset={8} className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-foreground">{e.label}</DropdownMenuLabel>
          {e.pages.map((p) => (
            <DropdownMenuItem key={p.href} render={<Link href={p.href} title={p.hint} />} className={isOn(current, p) ? "font-medium" : ""}>
              {p.icon && <p.icon />}
              {p.label}
              {!!p.badge && <span className="ms-auto text-xs text-danger-fg tabular-nums">{p.badge}</span>}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The panel folded to a column of icons: open it again, Home, My tasks, then each app in its colour. */
function FoldedColumn({ d, fold }: { d: SidebarData; fold: (f: boolean) => void }) {
  const tasks = d.entries.find((e) => e.key === "tasks");
  const apps = d.entries.filter((e) => !TOP_APPS.has(e.key) && !RAIL_APPS.has(e.key));
  const plain = (on: boolean) => `${COL_BTN} ${on ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`;
  return (
    <div className="flex h-full w-12 shrink-0 flex-col items-center border-e bg-card">
      <div className="grid h-(--header-h) shrink-0 place-items-center">
        <button type="button" onClick={() => fold(false)} aria-label="Show the menu" title="Show the menu" className={plain(false)}>
          <PanelLeftOpen className="size-[1.125rem] rtl:rotate-180" strokeWidth={1.75} />
        </button>
      </div>
      <nav aria-label="Apps" className="grid min-h-0 w-full flex-1 content-start justify-items-center gap-1 overflow-y-auto py-2 [scrollbar-width:none]">
        <Link href="/" aria-label="Home" title="Home" aria-current={d.current === "/" ? "page" : undefined} className={plain(d.current === "/")}>
          <House className="size-[1.125rem]" strokeWidth={1.75} />
        </Link>
        {tasks && (
          <Link href={tasks.href ?? "/tasks"} aria-label="My tasks" title={tasks.badge ? `My tasks: ${tasks.hint ?? tasks.badge}` : "My tasks"} aria-current={entryOn(d.current, tasks) ? "page" : undefined} className={plain(entryOn(d.current, tasks))}>
            <SquareCheckBig className="size-[1.125rem]" strokeWidth={1.75} />
            {!!tasks.badge && <span className="absolute end-1.5 top-1.5 size-2 rounded-full bg-danger ring-2 ring-card" />}
          </Link>
        )}
        <span className="my-1 h-px w-6 bg-border" aria-hidden />
        {apps.map((e) => (
          <span key={e.key} style={tintStyle(e.tint)} className="contents">
            <FoldedApp e={e} current={d.current} />
          </span>
        ))}
      </nav>
    </div>
  );
}

/* ───────────────────────── The whole menu ───────────────────────── */

/**
 * The company's menu on a computer. A thin rail holds All apps (hover shows every app with a line about each), search
 * and the tools used from anywhere, with the small buttons at its foot. Beside it the panel: the company, search, Home
 * and My tasks, then every app in its colour, opening to its pages, with "+" to make something there; the plan card at
 * the foot for the owner and admins. Folded, the panel becomes a column of icons and an app's pages show on hover.
 * Nobody sees an app or page they may not open: the menu is built from the module files with their rights and the
 * company's features.
 */
export function CompanySidebar({ d, folded = false, fold }: { d: SidebarData; folded?: boolean; fold: (f: boolean) => void }) {
  return (
    <div className="flex h-full">
      <Rail d={d} />
      {folded ? (
        <FoldedColumn d={d} fold={fold} />
      ) : (
        <div className="flex h-full min-w-0 flex-1 flex-col border-e bg-card">
          <div className="flex h-(--header-h) shrink-0 items-center gap-1 border-b ps-3 pe-1.5">
            <CompanyName d={d} />
            <button type="button" onClick={() => fold(true)} aria-label="Fold the menu" title="Fold the menu" className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
              <PanelLeftClose className="size-[1.125rem] rtl:rotate-180" strokeWidth={1.75} />
            </button>
          </div>
          <div className="px-2.5 pt-2.5">
            <CommandBox />
          </div>
          <nav aria-label="Menu" className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-2.5 py-2.5 [scrollbar-gutter:stable] [scrollbar-width:thin]">
            <PanelList d={d} />
          </nav>
          {d.plan && (
            <div className="shrink-0 p-2.5 pt-1">
              <PlanBox card={d.plan} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The company's menu on a phone: the panel without the rail, so chat, files and notifications join the list. */
export function PhoneMenu({ d, onGo }: { d: SidebarData; onGo: () => void }) {
  return (
    <div className="flex h-full flex-col bg-card">
      <div className="flex h-(--header-h) shrink-0 items-center gap-2.5 border-b px-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar text-sidebar-accent-foreground">
          <BrandMark className="size-4" accent="var(--sidebar-indicator)" />
        </span>
        <CompanyName d={d} />
      </div>
      <nav aria-label="Menu" className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto p-3">
        <CommandBox onGo={onGo} />
        <PanelList d={d} phone onGo={onGo} />
        {d.plan && <PlanBox card={d.plan} />}
      </nav>
      <div className="shrink-0 border-t px-3 py-1.5">
        <RailFoot settings={d.settings.length > 0} current={d.current} help={d.help} row onGo={onGo} />
      </div>
    </div>
  );
}
