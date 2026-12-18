"use client";

import { create } from "zustand";
import type { SettingValue } from "@/modules/settings";

/** What was typed on the settings pages and not saved yet. One bar saves all of it, whichever page is open. */
interface Drafts {
  values: Record<string, SettingValue>;
  put: (key: string, value: SettingValue | undefined) => void;
  clear: () => void;
}

export const useDrafts = create<Drafts>()((set) => ({
  values: {},
  put: (key, value) =>
    set((s) => {
      const next = { ...s.values };
      if (value === undefined) delete next[key];
      else next[key] = value;
      return { values: next };
    }),
  clear: () => set({ values: {} }),
}));
