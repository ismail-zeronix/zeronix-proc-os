"use client";

import Link from "next/link";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { findHelp, helpGroups, type HelpText } from "@/lib/help";

/** Every article by subject, narrowed while typing. */
export function HelpList({ articles }: { articles: HelpText[] }) {
  const [q, setQ] = useState("");
  const groups = helpGroups(findHelp(articles, q));
  return (
    <>
      <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="What do you want to do?" aria-label="Search the help" className="max-w-md" />
      {!groups.length && <p className="text-sm text-muted-foreground">Nothing about that yet. Try another word, or write to us.</p>}
      <div className="gap-3 md:columns-2 xl:columns-3">
        {groups.map((g) => (
          <section key={g.key} aria-label={g.label} className="mb-3 break-inside-avoid rounded-lg border bg-card">
            <h2 className="border-b px-3 py-2 text-sm font-semibold text-heading">{g.label}</h2>
            <ul className="p-1">
              {g.articles.map((a) => (
                <li key={a.slug}>
                  <Link href={`/help/${a.slug}`} className="block rounded-md px-2 py-1.5 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                    <span className="block text-sm font-medium text-heading">{a.title}</span>
                    <span className="block text-xs text-muted-foreground">{a.about}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
