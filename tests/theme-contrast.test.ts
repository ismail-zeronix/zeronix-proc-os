/**
 * The SaaS theme's colours meet WCAG AA: 4.5:1 for text, 3:1 for icons, focus rings and other non-text marks.
 * Reads src/app/theme-saas.css itself, so a changed value is checked without touching this file.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/contrast";

const css = readFileSync(fileURLToPath(new URL("../src/app/theme-saas.css", import.meta.url)), "utf8");

/** The `--name: #hex` values of the first block whose selector starts with `selector`. */
function block(selector: string): Record<string, string> {
  const at = css.indexOf(selector);
  if (at < 0) throw new Error(`no block ${selector}`);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g)) out[m[1]] = m[2];
  return out;
}

const light = block(':root[data-theme="saas"],');
const dark = { ...light, ...block(':root.dark[data-theme="saas"],') };

type Pair = [fg: string, bg: string, min: number];
const STATUS = ["success", "warning", "danger", "info", "pending", "ai", "analytics"];
const APPS = ["crm", "sales", "accounts", "projects", "inventory", "tasks", "files", "chat", "admin", "purchases", "attendance", "reports"];

const common: Pair[] = [
  ["foreground", "background", 4.5],
  ["foreground", "card", 4.5],
  ["foreground", "popover", 4.5],
  ["heading", "background", 4.5],
  ["heading", "card", 4.5],
  ["muted-foreground", "background", 4.5],
  ["muted-foreground", "card", 4.5],
  ["muted-foreground", "muted", 4.5],
  ["primary-foreground", "primary", 4.5],
  ["primary-solid-foreground", "primary-solid", 4.5],
  ["primary-solid-foreground", "primary-hover", 4.5],
  ["primary", "background", 4.5],
  ["primary", "card", 4.5],
  ["secondary-foreground", "secondary", 4.5],
  ["accent-foreground", "accent", 4.5],
  ["foreground", "selected", 4.5],
  ["destructive", "card", 4.5],
  ["destructive", "background", 4.5],
  ["ring", "card", 3],
  ["ring", "background", 3],
  ["sidebar-foreground", "sidebar", 4.5],
  ["sidebar-muted", "sidebar", 4.5],
  ["sidebar-accent-foreground", "sidebar-hover", 4.5],
  ["foreground", "surface-sunken", 4.5],
  ["muted-foreground", "surface-sunken", 4.5],
  ["heading", "popover", 4.5],
  ["sidebar-accent-foreground", "sidebar-accent", 4.5],
  ["sidebar-primary-foreground", "sidebar-primary", 4.5],
  ["sidebar-indicator", "sidebar-accent", 3],
  ["sidebar-indicator", "sidebar", 3],
  ["button-soft-fg", "button-soft", 4.5],
  ["table-head-fg", "table-head", 4.5],
  ["muted-foreground", "table-head", 4.5],
  ["heading", "option-marked", 4.5],
  ["muted-foreground", "option-marked", 4.5],
  ["option-marked-bar", "option-marked", 3],
  ["hero-fg", "hero-to", 4.5],
  ["hero-fg", "hero-from", 4.5],
  ["hero-sub", "hero-from", 4.5],
  ...STATUS.flatMap((s): Pair[] => [
    [`${s}-fg`, "card", 4.5],
    [`${s}-fg`, "background", 4.5],
  ]),
];

const lightOnly: Pair[] = [
  ...STATUS.map((s): Pair => [`${s}-fg`, `${s}-subtle`, 4.5]),
  ...APPS.map((a): Pair => [`app-${a}`, `app-${a}-tint`, 3]),
];
const darkOnly: Pair[] = APPS.map((a): Pair => [`app-${a}`, "card", 3]);

function check(theme: Record<string, string>, pairs: Pair[]) {
  const failures: string[] = [];
  for (const [fg, bg, min] of pairs) {
    expect(theme[fg], `--${fg} is a hex colour`).toBeDefined();
    expect(theme[bg], `--${bg} is a hex colour`).toBeDefined();
    const r = contrastRatio(theme[fg], theme[bg])!;
    if (r < min) failures.push(`--${fg} ${theme[fg]} on --${bg} ${theme[bg]}: ${r.toFixed(2)} < ${min}`);
  }
  expect(failures).toEqual([]);
}

describe("SaaS theme contrast (WCAG AA)", () => {
  it("light", () => check(light, [...common, ...lightOnly]));
  it("dark", () => check(dark, [...common, ...darkOnly]));
});
