"use client";

import { CircleHelp, Moon, Settings2, Sparkles, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { ChangelogDot } from "@/components/changelog/seen";
import type { PlanCard } from "@/lib/plan-card";

/** The trial or renewal card at the foot of the panel: days left, a bar of the time used, the way to choose a plan. Owner and admins only. */
export function PlanBox({ card }: { card: PlanCard }) {
  const left = card.daysLeft;
  const past = left !== null && left < 0;
  const used = card.totalDays && left !== null ? Math.min(100, Math.max(4, Math.round(((card.totalDays - Math.max(0, left)) / card.totalDays) * 100))) : null;
  const bar = card.tone === "bad" ? "bg-danger" : card.tone === "warn" ? "bg-warning" : "bg-primary-solid";
  const when = left === null ? (card.plan === "trial" ? "No end date" : "Paid") : past ? (card.plan === "trial" ? "Trial ended" : "Payment due") : left === 0 ? "Last day" : `${left} ${left === 1 ? "day" : "days"} left`;
  return (
    <div className="grid gap-1.5 rounded-xl border bg-surface-sunken p-2.5" title={card.label}>
      <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
        <span className="truncate">
          {card.plan === "trial" ? "Free trial" : "Your plan"}
          {card.name && ` · ${card.name}`}
        </span>
        {card.limit !== null && (
          <span className="shrink-0 tabular-nums" title="People on the plan">
            {card.people}/{card.limit} people
          </span>
        )}
      </div>
      <span className={`text-sm font-semibold ${card.tone === "bad" ? "text-danger-fg" : card.tone === "warn" ? "text-warning-fg" : "text-foreground"}`}>{when}</span>
      {used !== null && (
        <span className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Trial used" aria-valuenow={used} aria-valuemin={0} aria-valuemax={100}>
          <span className={`block h-full rounded-full ${bar}`} style={{ width: `${used}%` }} />
        </span>
      )}
      <a href={card.contact} className="mt-1 inline-flex h-8 items-center justify-center rounded-lg bg-foreground px-2 text-xs font-medium text-background outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring/50">
        {card.plan === "trial" ? "Upgrade plan" : "Renew"}
      </a>
    </div>
  );
}

const ICON = "relative grid size-9 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 [&_svg]:size-[1.125rem] [&_svg]:stroke-[1.75] max-md:hover:bg-muted";

/** The small buttons at the foot of the rail: what is new, the light or dark screen, help, and Settings for those who may. */
export function RailFoot({ settings, current, help, row = false, onGo }: { settings: boolean; current: string; help: string; /** Side by side (the phone's menu) instead of stacked. */ row?: boolean; onGo?: () => void }) {
  const { resolvedTheme, setTheme } = useTheme();
  const inSettings = current === "/settings" || current.startsWith("/settings/");
  return (
    <div className={row ? "flex items-center justify-between" : "grid justify-items-center gap-1"}>
      <Link href="/changelog" onClick={onGo} aria-label="What's new" title="What's new" className={ICON}>
        <Sparkles />
        <ChangelogDot className="absolute end-2 top-2" />
      </Link>
      <button type="button" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} aria-label="Light or dark screen" title="Light or dark screen" className={ICON}>
        <Sun className="hidden dark:block" />
        <Moon className="dark:hidden" />
      </button>
      <a href={help} aria-label="Help" title="Help: write to support" className={ICON}>
        <CircleHelp />
      </a>
      {settings && (
        <Link href="/settings" onClick={onGo} aria-label="Settings" title="Settings" aria-current={inSettings ? "page" : undefined} className={`${ICON} ${inSettings ? "bg-card text-foreground shadow-xs" : ""}`}>
          <Settings2 />
        </Link>
      )}
    </div>
  );
}
