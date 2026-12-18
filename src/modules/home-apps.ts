import type { LucideIcon } from "lucide-react";
import { menuFor, settingsEntry, stripLabel, type AppBadge, type Holds } from "./menu";

export type { AppBadge };

export interface HomeApp {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** The colour pair, `--app-‹tint›` (theme-saas.css). */
  tint: string;
  badge?: AppBadge;
}

/**
 * The apps of the home strip: the same apps as the menu's rail (modules/menu.ts APPS), each opening where the rail does,
 * so a feature that is off and a right that is missing hide it in both places. Settings comes last, for those who may.
 */
export function homeAppsFor(h: Holds): HomeApp[] {
  return [...menuFor(h).filter((e) => e.key !== "home"), ...settingsEntry(h)].map((e) => ({ key: e.key, label: stripLabel(e), href: e.href ?? "/", icon: e.icon, tint: e.tint ?? "admin", badge: e.strip }));
}
