import type { LucideIcon } from "lucide-react";

/**
 * One file per app describes it: what can be switched on and off, what a role may do, its menu, its "+ New" entries and
 * the numbers of its documents. The platform console, the settings, the roles, the menu, the search and the server's
 * checks are all drawn from these descriptions, so adding a feature or a page is adding one entry here.
 */

/** The few things a role may do with a kind of record. */
export type Verb = "see" | "make" | "edit" | "cancel" | "export";

/** A part of the product that a company may have or not. What is not a feature (invoices, the books) is always there. */
export interface FeatureDef {
  key: string;
  label: string;
  /** One line: what it adds, in plain words. */
  adds: string;
  /** Works only while this other feature works. */
  needs?: string;
}

/** A kind of record, with what a role may do with it. A right is "‹area›.‹verb›", for example "invoices.make". */
export interface AreaDef {
  key: string;
  label: string;
  verbs: readonly Verb[];
  feature?: string;
}

/** A single sensitive right that is not about one kind of record ("see cost and margin"). */
export interface SpecialDef {
  key: string;
  label: string;
  hint?: string;
  feature?: string;
}

export type MenuGroup = "home" | "sales" | "deals" | "purchases" | "items" | "projects" | "tasks" | "files" | "chat" | "attendance" | "accounting" | "reports";

/** A page of the menu. Shown to whoever has the right, while its feature works: the page itself checks the same. */
export interface PageDef {
  href: string;
  label: string;
  group: MenuGroup;
  /** Order inside the group. */
  pos: number;
  right: string;
  feature?: string;
  /** Shown only while this feature is off (what a company does by hand when it does not have the feature). */
  unless?: string;
  /** Name of the number shown beside it (lib/menu-badges.ts). */
  badge?: string;
  /** Other addresses that belong to it, so it stays lit there. */
  also?: readonly string[];
  /** Other words people type to find it. */
  words?: string;
  /** Its icon in the menu; the app's own icon when left out. */
  icon?: LucideIcon;
  /** The heading it stands under in the app's menu ("Selling", "Money"); pages without one come first, with no heading. */
  section?: string;
}

/** An entry of "+ New". */
export interface CreateDef {
  key: string;
  label: string;
  href: string;
  right: string;
  feature?: string;
  pos: number;
}

/** A document with its own running number. The values are what a new company starts with; it changes them in Settings. */
export interface NumberDef {
  key: string;
  label: string;
  prefix: string;
  /** The year in the number: none, 2027 or 27. */
  year: "none" | "yyyy" | "yy";
  digits: number;
  /** Starts at 1 again each financial year. */
  yearly: boolean;
  /** A tax paper: an auditor asks about a gap, so skipping ahead needs a reason. */
  tax?: boolean;
  feature?: string;
}

export interface ModuleDef {
  key: string;
  label: string;
  icon: LucideIcon;
  features?: readonly FeatureDef[];
  areas?: readonly AreaDef[];
  rights?: readonly SpecialDef[];
  pages?: readonly PageDef[];
  create?: readonly CreateDef[];
  numbers?: readonly NumberDef[];
}

/** Keeps the exact keys of a module, so features and rights are checked by the compiler everywhere they are named. */
export const defineModule = <const M extends ModuleDef>(m: M): M => m;
