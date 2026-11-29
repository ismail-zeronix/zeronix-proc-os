#!/usr/bin/env node
/**
 * Fails when a screen uses a fixed Tailwind palette colour (text-red-700, bg-emerald-500/15 ...) instead of a design
 * token (text-danger-fg, bg-success-subtle, text-muted-foreground ...). Tokens follow the theme (Zeronix or SaaS) and
 * dark mode on their own; see UI-GUIDELINES.md "Colour".
 *
 *   node scripts/check-colors.mjs
 *
 * Allowed: the paper documents and print pages (always light, coloured by the document template), Zeronix-only apps
 * (never shown in the SaaS install), the brand palette scales themselves, and the few places listed in ALLOW_FILES.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../src", import.meta.url));

const ALLOW_PATHS = [
  // paper: documents, print pages, the printable report
  /doc-parts|money-documents|sales-document|quote-document|payslip-document|report-view|company-profile|signature-preview|lib\/doc-style/,
  /\/proposal\/|\/print\//,
  // Zeronix-only apps and features (lib/edition.ts): never in the SaaS install
  /\/procurement\/|\/website\/|\/prospecting\/|\/newsletter\/|\/mail\/|\/knowledge\/|\/crm\/team|payroll|chat\/web-|import-docs|supplier-type|price-chart/,
  // the design system page shows the raw scales on purpose; shadcn primitives keep their upstream classes
  /design-system|components\/ui\//,
];

const ALLOW_FILES = new Set([
  "app/(app)/admin/doc-brand-ui.tsx", // previews a logo on a dark sheet
  "app/(app)/chat/chat-page.tsx", // search-hit highlight
  "app/(platform)/platform/layout.tsx", // the operator console's own dark bar
  "components/attendance/header-clock.tsx", // the LCD clock (theme-saas.css restyles it)
  "components/attendance/status-cell.tsx", // attendance calendar colours (--att-* backgrounds)
  "components/mention-text.tsx", // highlight of a mention of yourself
  "components/sales-bits.tsx", // the website-chat source badge (Zeronix only)
]);

const PALETTE = /\b(?:bg|text|border|ring|fill|stroke|divide|outline|from|to|via|decoration|placeholder|caret|accent)-(?:red|emerald|amber|green|yellow|orange|sky|blue|indigo|violet|purple|pink|rose|teal|cyan|lime|fuchsia|neutral|zinc|gray|stone|slate)-\d{2,3}\b/g;

const problems = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(tsx|ts)$/.test(e.name)) {
      const rel = relative(ROOT, p).split(sep).join("/");
      if (ALLOW_FILES.has(rel) || ALLOW_PATHS.some((r) => r.test("/" + rel))) continue;
      readFileSync(p, "utf8")
        .split("\n")
        .forEach((line, i) => {
          for (const m of line.matchAll(PALETTE)) problems.push(`src/${rel}:${i + 1}  ${m[0]}`);
        });
    }
  }
})(ROOT);

if (problems.length) {
  console.error(`${problems.length} fixed palette colour(s); use a design token instead (UI-GUIDELINES.md, Colour):\n${problems.join("\n")}`);
  process.exit(1);
}
console.log("check-colors: no fixed palette colours outside the allowed places.");
