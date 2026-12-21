import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { workingFeatures, featureStates, rightsOf } from "@/lib/access/resolve";
import { ALL_DEFAULTS, SETTING_DEFAULTS, type SettingKey } from "@/lib/settings";
import { FEATURES, isRight } from "@/modules";
import { ROLES, type RoleKey } from "@/modules/roles";
import { ALL_SETTINGS, fromText, SETTINGS, settingProblem, settingsFor, toText, type SettingDef } from "@/modules/settings";

/** Settings without a row of their own, on purpose: a part of the screen keeps them, or the system writes them. */
const ELSEWHERE: Partial<Record<SettingKey, string>> = {
  doc_style: "Paper design (its own part)",
  setup_draft: "the set-up wizard keeps its answers here until it is finished",
  notify_rules: "Alerts (its own part)",
  notify_digest_day: "written by the worker: the day the morning digest last went",
  notify_clear_day: "written by the worker: the day the end-of-day reminder last went",
};

const all = new Set(FEATURES.map((f) => f.key));
const holds = (role: RoleKey, features = all) => ({ rights: rightsOf(role, null, features), features });

describe("the list of settings (src/modules/settings.ts)", () => {
  it("names each setting once, and keeps each in a table that exists", () => {
    const keys = ALL_SETTINGS.map((s) => s.def.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) if (!/^(brand|org|books)\./.test(k)) expect(k in ALL_DEFAULTS, `${k} has no default in lib/settings.ts`).toBe(true);
  });

  it("gives every setting of the settings table a row, or says why it has none", () => {
    const shown = new Set(ALL_SETTINGS.map((s) => s.def.key));
    for (const key of Object.keys(SETTING_DEFAULTS) as SettingKey[]) expect(shown.has(key) || key in ELSEWHERE, `setting ${key} has no row`).toBe(true);
  });

  it("uses only rights and features that exist, and a part for every card without rows", () => {
    const parts = readFileSync("src/app/(app)/settings/parts/index.tsx", "utf8");
    for (const p of SETTINGS) {
      expect(isRight(p.edit), `${p.key}: ${p.edit}`).toBe(true);
      for (const r of p.see) expect(isRight(r), `${p.key}: ${r}`).toBe(true);
      if (p.feature) expect(all.has(p.feature)).toBe(true);
      for (const c of p.cards) {
        expect(!!c.settings?.length || !!c.part, `${p.key}/${c.key} is empty`).toBe(true);
        if (c.part) expect(parts.includes(`  ${c.part}:`), `no part ${c.part} in parts/index.tsx`).toBe(true);
        for (const s of c.settings ?? []) if (s.right) expect(isRight(s.right)).toBe(true);
      }
    }
  });

  it("gives a choice setting a valid default, and every default passes its own check", () => {
    for (const { def } of ALL_SETTINGS) {
      const text = ALL_DEFAULTS[def.key as SettingKey];
      if (text === undefined) continue;
      expect(settingProblem(def, fromText(def, text)), `${def.key} = ${text}`).toBeNull();
    }
  });
});

describe("who finds which settings", () => {
  it("shows the owner everything, admins all but the plan, and sales and store nothing", () => {
    expect(settingsFor(holds("owner")).length).toBe(SETTINGS.length);
    // the plan is the owner's alone
    expect(settingsFor(holds("admin")).some((p) => p.key === "plan")).toBe(false);
    expect(settingsFor(holds("admin")).length).toBe(SETTINGS.length - 1);
    expect(settingsFor(holds("sales"))).toEqual([]);
    expect(settingsFor(holds("store"))).toEqual([]);
  });

  it("lets the accountant see the settings and change only the books", () => {
    const pages = settingsFor(holds("accountant"));
    expect(pages.map((p) => p.key)).toEqual(expect.arrayContaining(["accounting", "tax"]));
    const h = holds("accountant");
    expect(h.rights.has("settings.edit")).toBe(false);
    expect(h.rights.has("books.edit")).toBe(true);
  });

  it("leaves out the pages, cards and rows of a feature that is off", () => {
    const off = new Set([...all].filter((k) => k !== "crm" && k !== "stock"));
    const keys = settingsFor(holds("owner", off)).map((p) => p.key);
    expect(keys).not.toContain("crm");
    expect(settingsFor(holds("owner", off)).flatMap((p) => p.cards).some((c) => c.feature === "stock")).toBe(false);
  });

  it("leaves out what the platform hides", () => {
    const hidden = new Set(["quote_valid_days"]);
    const rows = settingsFor(holds("owner"), hidden).flatMap((p) => p.cards.flatMap((c) => c.settings ?? []));
    expect(rows.some((s) => s.key === "quote_valid_days")).toBe(false);
  });

  it("works out the same from a plan: a feature the owner switched off is gone for everyone", () => {
    const plan = { package: "full", features: [...all], exceptions: {}, locks: {}, userLimit: null };
    const on = workingFeatures(featureStates(plan, new Set(["crm"]), "2027-01-01"));
    for (const r of ROLES) expect(settingsFor({ rights: rightsOf(r.key, null, on), features: on }).some((p) => p.key === "crm")).toBe(false);
  });
});

describe("answers between the screen and the database", () => {
  const def = (type: SettingDef["type"], extra: Partial<SettingDef> = {}): SettingDef => ({ key: "x", label: "X", type, ...extra });

  it("keeps lists clean and switches as on or off", () => {
    expect(toText(def("list"), [" Cash ", "cash", "Card"])).toBe('["Cash","Card"]');
    expect(fromText(def("list"), "not json")).toEqual([]);
    expect(toText(def("switch"), true)).toBe("on");
    expect(fromText(def("switch"), "off")).toBe(false);
    expect(toText(def("days"), ["5", "0", "5"])).toBe("0,5");
  });

  it("refuses answers that are out of range", () => {
    expect(settingProblem(def("number", { min: 0, max: 90, unit: "days" }), "120")).toMatch(/90/);
    expect(settingProblem(def("number", { unit: "days" }), "1.5")).toMatch(/whole/);
    expect(settingProblem(def("color"), "red")).toMatch(/colour/);
    expect(settingProblem(def("time"), "25:00")).toMatch(/time/);
    expect(settingProblem(def("list"), [])).toMatch(/at least one/);
    expect(settingProblem(def("days"), ["0", "1", "2", "3", "4", "5", "6"])).toMatch(/working day/);
    expect(settingProblem(def("choice", { options: [{ value: "a", label: "A" }] }), "b")).toMatch(/choose/);
  });
});
