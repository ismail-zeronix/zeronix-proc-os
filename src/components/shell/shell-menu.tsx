"use client";

import { CircleHelp, MessageCircle, PanelLeft, Settings2 } from "lucide-react";
import Link from "next/link";
import { BrandMark } from "@/components/brand/graphics";
import type { PlanCard } from "@/lib/plan-card";
import type { NavApp, NavGroup } from "@/modules/nav";

export interface ShellMenuData {
  company: string;
  /** "AED", "OMR": under the company's name. */
  sub: string;
  groups: NavGroup[];
  /** The app the open page belongs to. */
  current?: string;
  /** Where Settings opens; none for someone who may not see them. */
  settings?: string;
  plan: PlanCard | null;
}

/**
 * The company's menu: apps only, never pages, so it never opens, closes or moves. Folded it is a column of
 * icons with their names on hover. The trial line at its foot is for the owner and the admins. On phones it also lists
 * the team chat, which a computer has in the top bar (`chat`: unread messages).
 */
export function ShellMenu({ d, folded, chat = null, onFold, onGo, onHelp }: { d: ShellMenuData; folded: boolean; chat?: number | null; onFold?: () => void; onGo?: () => void; /** Opens the help beside the page. */ onHelp: () => void }) {
  const chatRow = chat !== null && (
    <li key="chat">
      <AppLink app={{ key: "chat", label: "Team chat", icon: MessageCircle, tint: "chat", href: "/chat", badge: chat || undefined, tabs: [] }} on={false} folded={folded} onGo={onGo} />
    </li>
  );
  return (
    <div className="flex h-full flex-col gap-0.5 p-2.5">
      <div className={`mb-1.5 flex h-11 shrink-0 items-center gap-2.5 ${folded ? "justify-center" : "px-1"}`}>
        <Link href="/" onClick={onGo} aria-label="Home" className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-solid text-primary-solid-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <BrandMark className="size-5" />
        </Link>
        {!folded && (
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-sm font-semibold text-heading">{d.company}</span>
            <span className="block truncate text-xs text-muted-foreground">{d.sub}</span>
          </span>
        )}
        {onFold && !folded && (
          <button type="button" onClick={onFold} aria-label="Fold the menu" title="Fold the menu" className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
            <PanelLeft className="size-4 rtl:rotate-180" />
          </button>
        )}
      </div>
      {onFold && folded && (
        <button type="button" onClick={onFold} aria-label="Show the menu" title="Show the menu" className="mx-auto mb-1 grid size-9 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
          <PanelLeft className="size-4 rotate-180 rtl:rotate-0" />
        </button>
      )}
      <nav aria-label="Apps" className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 [scrollbar-width:thin]">
        {d.groups.map((g) => (
          <div key={g.key} className={g.label ? "mt-3" : ""}>
            {g.label && !folded && <p className="px-2.5 pb-1 text-[0.6875rem] font-semibold tracking-wider text-muted-foreground uppercase">{g.label}</p>}
            {g.label && folded && <div className="mx-auto mb-2 h-px w-6 bg-border" />}
            <ul className="grid gap-0.5">
              {g.apps.map((a) => (
                <li key={a.key}>
                  <AppLink app={a} on={d.current === a.key} folded={folded} onGo={onGo} />
                </li>
              ))}
              {g.key === "team" && chatRow}
            </ul>
          </div>
        ))}
        {/* a company without any team app still has its chat here */}
        {chatRow && !d.groups.some((g) => g.key === "team") && <ul className="mt-3">{chatRow}</ul>}
      </nav>
      <button
        type="button"
        data-punch-allow
        onClick={() => {
          onGo?.();
          onHelp();
        }}
        title={folded ? "Help" : "Help with this page (Shift + ?)"}
        aria-label="Help"
        className={`flex h-10 shrink-0 items-center gap-2.5 rounded-lg text-sm text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 ${folded ? "justify-center" : "px-2"}`}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
          <CircleHelp className="size-4" aria-hidden />
        </span>
        {!folded && "Help"}
      </button>
      {d.settings && (
        <Link
          href={d.settings}
          onClick={onGo}
          title={folded ? "Settings" : undefined}
          className={`flex h-10 shrink-0 items-center gap-2.5 rounded-lg text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 ${folded ? "justify-center" : "px-2"} text-foreground`}
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
            <Settings2 className="size-4" aria-hidden />
          </span>
          {!folded && "Settings"}
        </Link>
      )}
      {d.plan && !folded && (
        <a href={d.plan.contact} className={`mt-1 flex shrink-0 items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${d.plan.tone === "ok" ? "bg-accent text-heading" : "bg-warning-subtle text-warning-fg"}`}>
          <span className="truncate">{d.plan.plan === "trial" ? `Trial · ${d.plan.daysLeft ?? 0} days left` : d.plan.label}</span>
          <span className="shrink-0 font-semibold text-primary">{d.plan.plan === "trial" ? "Upgrade" : "Plan"}</span>
        </a>
      )}
    </div>
  );
}

function AppLink({ app, on, folded, onGo }: { app: NavApp; on: boolean; folded: boolean; onGo?: () => void }) {
  return (
    <Link
      href={app.href}
      onClick={onGo}
      title={folded ? (app.badge && app.hint ? `${app.label}: ${app.hint}` : app.label) : app.hint}
      aria-current={on ? "page" : undefined}
      className={`relative flex h-10 items-center gap-2.5 rounded-lg text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 ${folded ? "justify-center" : "px-2"} ${on ? "bg-accent font-semibold text-heading" : "text-foreground"}`}
    >
      <span className={`grid size-7 shrink-0 place-items-center rounded-md ${app.tint ? "" : "bg-muted text-muted-foreground"}`} style={app.tint ? { background: `var(--app-${app.tint}-tint)`, color: `var(--app-${app.tint})` } : undefined}>
        <app.icon className="size-4" aria-hidden />
      </span>
      {!folded && <span className="min-w-0 flex-1 truncate">{app.label}</span>}
      {!!app.badge && !folded && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-danger-subtle px-1.5 text-xs font-semibold text-danger-fg">{app.badge}</span>}
      {!!app.badge && folded && <span className="absolute end-2 top-1.5 size-2 rounded-full bg-danger" />}
    </Link>
  );
}
