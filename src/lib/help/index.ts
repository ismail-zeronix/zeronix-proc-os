import type { Words } from "@/lib/countries/words";
import type { Holds } from "@/modules/menu";
import { ARTICLES } from "./articles";
import { HELP_GROUPS, type HelpArticle, type HelpBlock, type HelpGroup } from "./types";

/** What the browser gets: only what this person can use, in the words of their country. */
export type HelpText = Pick<HelpArticle, "slug" | "group" | "title" | "about" | "at" | "words" | "body">;

const linesOf = (b: HelpBlock): readonly string[] => (typeof b === "string" ? [b] : "steps" in b ? b.steps : "title" in b ? [b.title] : [b.note]);

export function helpFor(h: Holds, words: Words): HelpText[] {
  const say = (s: string) => s.replace(/\{(\w+)\}/g, (all, k: string) => (k in words ? String(words[k as keyof Words]) : all));
  const block = (b: HelpBlock): HelpBlock => (typeof b === "string" ? say(b) : "steps" in b ? { steps: b.steps.map(say) } : "title" in b ? { title: say(b.title) } : { note: say(b.note) });
  return ARTICLES.filter((a) => (!a.right || h.rights.has(a.right)) && (!a.feature || h.features.has(a.feature)) && (!a.unless || !h.features.has(a.unless))).map((a) => ({
    slug: a.slug,
    group: a.group,
    title: a.title,
    about: a.about,
    at: a.at,
    words: a.words,
    body: a.body.map(block),
  }));
}

/** How closely an article belongs to a page: 0 = not at all, more = a longer address of its own. */
function fit(a: HelpText, path: string): number {
  return Math.max(0, ...a.at.map((x) => (x.startsWith("=") ? (path === x.slice(1) ? 1000 : 0) : path === x || path.startsWith(`${x}/`) ? x.length : 0)));
}

/** The articles about the page that is open, the closest first. */
export const helpOn = (list: HelpText[], path: string): HelpText[] =>
  list
    .map((a) => ({ a, n: fit(a, path) }))
    .filter((x) => x.n)
    .sort((x, y) => y.n - x.n)
    .map((x) => x.a);

/** Every word typed must be somewhere in it; one in the title comes first. */
export function findHelp(list: HelpText[], q: string): HelpText[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const has = (text: string) => words.every((w) => text.includes(w));
  return list
    .map((a) => {
      const top = `${a.title} ${a.words ?? ""}`.toLowerCase();
      return { a, n: has(top) ? 2 : has(`${top} ${a.about} ${a.body.flatMap(linesOf).join(" ")}`.toLowerCase()) ? 1 : 0 };
    })
    .filter((x) => x.n)
    .sort((x, y) => y.n - x.n)
    .map((x) => x.a);
}

export const helpGroups = (list: HelpText[]): { key: HelpGroup; label: string; articles: HelpText[] }[] =>
  HELP_GROUPS.map((g) => ({ ...g, articles: list.filter((a) => a.group === g.key) })).filter((g) => g.articles.length);
