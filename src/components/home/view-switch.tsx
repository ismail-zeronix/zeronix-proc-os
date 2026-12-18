"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export type HomeView = "company" | "mine";

/** Read by the server page, so the home opens on the same view next time. */
const saveView = (v: HomeView) => {
  document.cookie = `home_view=${v}; path=/; max-age=31536000; samesite=lax`;
};

/**
 * Company | Mine on the owner's home: the whole company, or the same day a salesperson gets, over their own records.
 * Kept in a cookie for a year, so the home opens the same way next time. `links` (the sample page) moves by address instead.
 */
export function ViewSwitch({ value, links }: { value: HomeView; links?: Record<HomeView, string> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const pick = (v: HomeView) => {
    if (v === value) return;
    if (links) return start(() => router.push(links[v], { scroll: false }));
    saveView(v);
    start(() => router.refresh());
  };
  const options: { key: HomeView; label: string }[] = [
    { key: "company", label: "Company" },
    { key: "mine", label: "Mine" },
  ];
  return (
    <div role="tablist" aria-label="Whose home" data-slot="segmented" aria-busy={pending || undefined} className="inline-flex w-fit rounded-lg border bg-muted/50 p-0.5">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button
            key={o.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => pick(o.key)}
            className={`flex h-[1.625rem] items-center rounded-md px-2.5 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${on ? "bg-card text-heading shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
