import type { CSSProperties } from "react";
import type { MenuEntry } from "@/modules/menu";

/** Whether the person is on this page (or one below it). Home never matches here: it is only lit on its own address. */
export const isOn = (current: string, p: { href?: string; also?: readonly string[] }) => [p.href, ...(p.also ?? [])].some((h) => !!h && h !== "/" && (current === h || current.startsWith(`${h}/`)));

/** Whether this entry is where the person is now: Home only on its own address, an app on any of its pages. */
export const entryOn = (current: string, e: MenuEntry) => (e.exact ? current === e.href : (e.pages ?? [e]).some((p) => isOn(current, p)));

/** The app's colour pair for the icons inside (`--app`, `--app-tint`). */
export const tintStyle = (tint?: string) => (tint ? ({ "--app": `var(--app-${tint})`, "--app-tint": `var(--app-${tint}-tint)` } as CSSProperties) : undefined);
