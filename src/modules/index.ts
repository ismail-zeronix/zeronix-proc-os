import type { LucideIcon } from "lucide-react";
import { accounting } from "./accounting";
import { attendance } from "./attendance";
import { chat } from "./chat";
import { company } from "./company";
import { crm } from "./crm";
import { files } from "./files";
import { items } from "./items";
import { projects } from "./projects";
import { purchases } from "./purchases";
import { sales } from "./sales";
import { tasks } from "./tasks";
import type { AreaDef, CreateDef, FeatureDef, ModuleDef, NumberDef, PageDef, SpecialDef, Verb } from "./types";

/** Every app of the product, in the order the console, the settings and the roles list them. */
export const MODULES = [sales, purchases, items, accounting, crm, projects, tasks, files, chat, attendance, company] as const;

type Mod = (typeof MODULES)[number];
type Of<M, K extends string> = M extends { readonly [k in K]: readonly (infer X)[] } ? X : never;
type Keyed<X> = X extends { readonly key: infer K extends string } ? K : never;
type AreaRight<A> = A extends { readonly key: infer K extends string; readonly verbs: readonly (infer V extends string)[] } ? `${K}.${V}` : never;

export type ModuleKey = Mod["key"];
export type FeatureKey = Keyed<Of<Mod, "features">>;
export type AreaKey = Keyed<Of<Mod, "areas">>;
/** What a role may do: "invoices.make", "margin.see"… Checked by the compiler wherever it is named. */
export type Right = AreaRight<Of<Mod, "areas">> | Keyed<Of<Mod, "rights">>;
export type NumberKey = Keyed<Of<Mod, "numbers">>;

interface In {
  module: ModuleKey;
}
export type Feature = Omit<FeatureDef, "key" | "needs"> & { key: FeatureKey; needs?: FeatureKey } & In;
export type Area = Omit<AreaDef, "key" | "feature"> & { key: AreaKey; feature?: FeatureKey } & In;
export type Special = Omit<SpecialDef, "key" | "feature"> & { key: Right; feature?: FeatureKey } & In;
export type MenuPage = Omit<PageDef, "right" | "feature" | "unless"> & { right: Right; feature?: FeatureKey; unless?: FeatureKey } & In;
export type Create = Omit<CreateDef, "right" | "feature"> & { right: Right; feature?: FeatureKey; icon: LucideIcon } & In;
export type NumberSeries = Omit<NumberDef, "key" | "feature"> & { key: NumberKey; feature?: FeatureKey } & In;

const all: readonly ModuleDef[] = MODULES;
const each = <X, Y>(pick: (m: ModuleDef) => readonly X[] | undefined) => all.flatMap((m) => (pick(m) ?? []).map((x) => ({ ...x, module: m.key }))) as unknown as Y[];

export const FEATURES = each<FeatureDef, Feature>((m) => m.features);
export const AREAS = each<AreaDef, Area>((m) => m.areas);
export const SPECIALS = each<SpecialDef, Special>((m) => m.rights);
export const PAGES = each<PageDef, MenuPage>((m) => m.pages);
export const CREATES = all.flatMap((m) => (m.create ?? []).map((c) => ({ ...c, module: m.key, icon: m.icon }))).sort((a, b) => a.pos - b.pos) as unknown as Create[];
export const NUMBERS = each<NumberDef, NumberSeries>((m) => m.numbers);

/** The plain words for what a role may do with a kind of record. */
export const VERB_LABELS: Record<Verb, string> = { see: "See", make: "Make", edit: "Edit", cancel: "Cancel", export: "Download" };

export interface RightDef {
  key: Right;
  /** For a kind of record: "Invoices and credit notes"; for a single right: its own words. */
  label: string;
  verb?: Verb;
  area?: AreaKey;
  feature?: FeatureKey;
  hint?: string;
  module: ModuleKey;
}

/** Every right, with the feature it belongs to (a right of a feature that is off does nothing). */
export const RIGHTS: RightDef[] = [
  ...AREAS.flatMap((a) => a.verbs.map((verb) => ({ key: `${a.key}.${verb}` as Right, label: a.label, verb, area: a.key, feature: a.feature, module: a.module }))),
  ...SPECIALS.map((s) => ({ key: s.key, label: s.label, hint: s.hint, feature: s.feature, module: s.module })),
];

const featureMap = new Map(FEATURES.map((f) => [f.key as string, f]));
const rightMap = new Map(RIGHTS.map((r) => [r.key as string, r]));
export const isFeature = (k: string): k is FeatureKey => featureMap.has(k);
export const isRight = (k: string): k is Right => rightMap.has(k);
export const featureDef = (k: FeatureKey): Feature => featureMap.get(k)!;
export const rightDef = (k: Right): RightDef => rightMap.get(k)!;
export const moduleDef = (k: ModuleKey) => MODULES.find((m) => m.key === k)!;
export const numberDef = (k: NumberKey): NumberSeries => NUMBERS.find((n) => n.key === k)!;

/** "make invoices", for messages: what the person tried to do. */
export function rightWords(k: Right): string {
  const r = rightDef(k);
  return r.verb ? `${VERB_LABELS[r.verb].toLowerCase()} ${r.label.toLowerCase()}` : r.label.toLowerCase();
}
