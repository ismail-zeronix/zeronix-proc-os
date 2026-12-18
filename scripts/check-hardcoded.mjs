#!/usr/bin/env node
/**
 * Fails when text people see names one country or one company: "AED", "UAE", "TRN", "FTA", "Emirate", "Dirham" or
 * "Zeronix" in a string or on a screen. What a company sees comes from its country (src/lib/countries, its tax regime in
 * src/lib/tax) and from the product name (PRODUCT), so a new country is one more file, never a hunt through screens.
 *
 *   node scripts/check-hardcoded.mjs
 *
 * Only text is checked: comments, import lines and names in the code (company.emirate, trn: ...) are fine. A line about
 * a feature of one country on purpose (the UAE's FTA Audit File) ends with the comment // country-ok.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../src", import.meta.url));

/** Where country words belong, or where they are about the platform itself. */
const ALLOW_PATHS = [
  /^lib\/countries\//, // the country packs and their words
  /^lib\/tax\//, // each country's tax regime and return
  /^lib\/words\.ts$/, // currency names in words
  /^lib\/currency\.ts$/,
  /^lib\/ledger\/coa-templates\.ts$/, // each country's chart of accounts
  /^content\//, // the platform's own legal text (ZeronixOS is a UAE company)
  /^lib\/changelog\.ts$/, // release notes as written at the time
  /design-system/, // sample data
  /^lib\/product\.ts$/,
  /^db\//,
];

const WORDS = /\b(AED|UAE|TRN|FTA|Emirates?|emirates?|Dirhams?|Zeronix)\b/;

/** The strings and screen text of a line, without comments. */
function textOf(line) {
  if (/country-ok/.test(line)) return [];
  const code = line.replace(/\/\/.*$/, "").trim();
  if (!code || code.startsWith("*") || code.startsWith("/*") || code.startsWith("import ")) return [];
  const out = [];
  for (const m of code.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)) out.push(m[1] ?? m[2] ?? m[3] ?? "");
  // text between JSX tags
  for (const m of code.matchAll(/>([^<>{}]+)</g)) out.push(m[1]);
  return out;
}

const problems = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name)) {
      const rel = relative(ROOT, p).split(sep).join("/");
      if (ALLOW_PATHS.some((r) => r.test(rel))) continue;
      readFileSync(p, "utf8")
        .split(/\r?\n/)
        .forEach((line, i) => {
          for (const t of textOf(line)) {
            // a key ("org.emirate", "nc-emirate") or a timezone ("Asia/Dubai") is not text people read
            if (/^[a-z][\w.-]*$/.test(t.trim())) continue;
            const words = t.replace(/\b[\w-]+\.[\w.]+\b|Asia\/\w+/g, "");
            const m = words.match(WORDS);
            if (m) problems.push(`${rel}:${i + 1}  "${m[1]}" in: ${t.slice(0, 90)}`);
          }
        });
    }
  }
})(ROOT);

if (problems.length) {
  console.error(`check-hardcoded: ${problems.length} text(s) name one country or company. Take the word from the company's country (lib/countries/words.ts) or PRODUCT:\n`);
  for (const p of problems) console.error("  " + p);
  process.exit(1);
}
console.log("check-hardcoded: no country or company words outside the country files.");
