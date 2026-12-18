import type { LucideIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "cn";

/**
 * An app's icon: a rounded tile in the app's light tint with the glyph in its colour (theme-saas.css `.app-icon`).
 * `tint` names the colour pair, `--app-‹tint›` and `--app-‹tint›-tint`. `off` greys it out.
 */
export function AppIcon({ tint, icon: Icon, off, className, iconClassName, children }: { tint: string; icon: LucideIcon; off?: boolean; className?: string; iconClassName?: string; children?: ReactNode }) {
  const style = { "--app": `var(--app-${tint})`, "--app-tint": `var(--app-${tint}-tint, var(--muted))` } as CSSProperties;
  return (
    <span data-off={off || undefined} className={cn("app-icon relative flex size-7 shrink-0 items-center justify-center rounded-lg", className)} style={style}>
      <Icon className={cn("size-4", iconClassName)} aria-hidden />
      {children}
    </span>
  );
}
