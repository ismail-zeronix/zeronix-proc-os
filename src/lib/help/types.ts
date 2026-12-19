import type { FeatureKey, Right } from "@/modules";

/** The groups of the Help page, in order; each is an app of the menu or a place of its own. */
export const HELP_GROUPS = [
  { key: "start", label: "First steps" },
  { key: "sales", label: "Sales" },
  { key: "crm", label: "CRM" },
  { key: "purchases", label: "Purchases" },
  { key: "items", label: "Items and stock" },
  { key: "money", label: "Bank and cash" },
  { key: "books", label: "Books and VAT" },
  { key: "team", label: "Team" },
  { key: "settings", label: "Settings" },
] as const;
export type HelpGroup = (typeof HELP_GROUPS)[number]["key"];

/**
 * A line of text. **Invoice** is the name of a button, a tab or a page, written exactly as on the screen
 * (tests/help.test.ts looks it up in the code, so a renamed button cannot leave the help behind).
 * [Customers](/customers) is a page to open. {taxId} and the like are the words of the reader's country (help/index.ts).
 */
export type HelpBlock = string | { steps: readonly string[] } | { title: string } | { note: string };

export interface HelpArticle {
  slug: string;
  group: HelpGroup;
  title: string;
  /** One line under the title and in the list. */
  about: string;
  /** Pages it is offered on: an address covers everything under it, "=/bank" only that page. */
  at: readonly string[];
  /** Only for people who may do it, and companies that have it. */
  right?: Right;
  feature?: FeatureKey;
  unless?: FeatureKey;
  /** Other words people type to find it. */
  words?: string;
  body: readonly HelpBlock[];
}
