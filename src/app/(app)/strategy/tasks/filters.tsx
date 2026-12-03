"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { ListSearch } from "@/components/list-search";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

export interface FilterDef {
  key: string;
  label: string;
  /** The value when the URL has none. */
  fallback: string;
  options: { value: string; label: string }[];
}

/** The filters of the task list: each change updates the address, so a filtered list can be shared or bookmarked. */
export function TaskFilters({ defs }: { defs: FilterDef[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const set = (key: string, value: string, fallback: string) => {
    const next = new URLSearchParams(sp);
    if (value === fallback) next.delete(key);
    else next.set(key, value);
    next.delete("page");
    start(() => router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false }));
  };
  // one even grid: search and person full width on a phone, then two rows of three, then one row of six; every box 32px high
  return (
    <div className={`grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-[minmax(12rem,1.4fr)_repeat(5,minmax(0,1fr))] ${pending ? "opacity-70" : ""}`}>
      <ListSearch placeholder="Search tasks" className="col-span-2 w-full sm:col-span-1" />
      {defs.map((d, n) => (
        <NativeSelect key={d.key} className={`w-full ${n === 0 ? "col-span-2 sm:col-span-1" : ""}`} aria-label={d.label} value={sp.get(d.key) ?? d.fallback} onChange={(e) => set(d.key, e.target.value, d.fallback)}>
          {d.options.map((o) => (
            <NativeSelectOption key={o.value} value={o.value}>
              {o.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ))}
    </div>
  );
}
