/**
 * The SaaS theme's colours meet WCAG AA: 4.5:1 for text, 3:1 for icons, focus rings and other non-text marks.
 * Reads src/app/theme-saas.css itself, so a changed value is checked without touching this file.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/contrast";

const css = readFileSync(fileURLToPath(new URL("../src/app/theme-saas.css", import.meta.url)), "utf8");

/** The raw `--name: value` pairs of the first block whose selector starts with `selector`. */
function raw(selector: string): Record<string, string> {
  const at = css.indexOf(selector);
  if (at < 0) throw new Error(`no block ${selector}`);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

/** Layer 1 of the sheet: the colour scales (the first plain `:root {` block). */
const scales = raw(":root {");

const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, "0");
const rgbOf = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** A role value as #rrggbb: plain hex, var(--x) of a scale or of the same block, or color-mix(in srgb, A p%, B). Undefined when it is see-through. */
function resolve(v: string | undefined, own: Record<string, string>, depth = 0): string | undefined {
  if (!v || depth > 8) return undefined;
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  const ref = v.match(/^var\(--([\w-]+)\)$/);
  if (ref) return resolve(own[ref[1]] ?? scales[ref[1]], own, depth + 1);
  const mix = v.match(/^color-mix\(in srgb, (.+) (\d+)%, (.+)\)$/);
  if (mix) {
    const a = resolve(mix[1], own, depth + 1), b = resolve(mix[3], own, depth + 1);
    if (!a || !b) return undefined;
    const p = Number(mix[2]) / 100, A = rgbOf(a), B = rgbOf(b);
    return "#" + A.map((x, i) => hex2(x * p + B[i] * (1 - p))).join("");
  }
  return undefined;
}

/** The colour roles of a block, resolved to hex. */
function block(selector: string, base: Record<string, string> = {}): Record<string, string> {
  const own = { ...base, ...raw(selector) };
  const out: Record<string, string> = {};
  for (const k of Object.keys(own)) {
    const h = resolve(own[k], own);
    if (h) out[k] = h;
  }
  return out;
}

const lightRaw = raw(':root[data-theme="saas"],');
const light = block(':root[data-theme="saas"],');
const dark = block(':root.dark[data-theme="saas"],', lightRaw);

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
  ["link", "card", 4.5],
  ["link", "background", 4.5],
  ["text-faint", "card", 4.5],
  ["text-faint", "input-bg", 4.5],
  ["tooltip-fg", "tooltip", 4.5],
  ["heading", "total-row", 4.5],
  ["kbd-fg", "kbd", 4.5],
  ["primary-solid-foreground", "primary-pressed", 4.5],
  ["primary-solid-foreground", "danger-solid", 4.5],
  ["primary-solid-foreground", "danger-solid-hover", 4.5],
  ["control-on", "card", 3],
  ["field-hover", "input-bg", 3],
  ["ring", "input-bg", 3],
  ...STATUS.map((s): Pair => [`${s}-fg`, `${s}-subtle`, 4.5]),
  ...STATUS.flatMap((s): Pair[] => [
    [`${s}-fg`, "card", 4.5],
    [`${s}-fg`, "background", 4.5],
  ]),
];

const lightOnly: Pair[] = [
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
