import type { CSSProperties, ReactNode } from "react";
import { cn } from "cn";
import type { AppDef } from "@/lib/apps";

/**
 * An app's icon on its tile, everywhere an app is shown (home, Apps switcher, phone menu, sidebar header). The look comes
 * from CSS (.app-icon in globals.css and theme-saas.css): Zeronix draws a solid tile with a white glyph, the SaaS look a
 * light tint with the glyph in the app's own colour. `off` = an app that is not live yet (greyed).
 */
export function AppIcon({
  app,
  off,
  className,
  iconClassName,
  children,
}: {
  app: Pick<AppDef, "key" | "icon" | "color">;
  off?: boolean;
  className?: string;
  iconClassName?: string;
  children?: ReactNode;
}) {
  const style = { "--app": app.color, "--app-tint": `var(--app-${app.key}-tint, var(--muted))` } as CSSProperties;
  return (
    <span data-off={off || undefined} className={cn("app-icon relative flex shrink-0 items-center justify-center", className)} style={style}>
      <app.icon className={iconClassName} aria-hidden />
      {children}
    </span>
  );
}
