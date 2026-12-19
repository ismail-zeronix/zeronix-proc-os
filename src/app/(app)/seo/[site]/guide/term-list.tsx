"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { seoPath } from "@/lib/website/seo-projects-core";
import { TERMS } from "./terms";

/** The word list with a search box; the "also called" names are found too. */
export function TermList({ site }: { site: string }) {
  const [q, setQ] = useState("");
  const want = q.trim().toLowerCase();
  const groups = TERMS.map((g) => ({ ...g, terms: g.terms.filter((t) => !want || `${t.term} ${t.also ?? ""} ${t.means}`.toLowerCase().includes(want)) })).filter((g) => g.terms.length);
  return (
    <div className="grid gap-4">
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input type="search" className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a word, e.g. CTR or canonical" aria-label="Find a word" />
      </div>
      {groups.length === 0 && <p className="text-sm text-muted-foreground">“{q.trim()}” is not in the list.</p>}
      {groups.map((g) => (
        <section key={g.group}>
          <h2 className="mb-1 text-base font-semibold">{g.group}</h2>
          <dl className="divide-y">
            {g.terms.map((t) => (
              <div key={t.term} className="grid gap-x-4 py-2 text-sm sm:grid-cols-[13rem_minmax(0,1fr)]">
                <dt>
                  <span className="font-medium">{t.term}</span>
                  {t.also && <span className="block text-xs text-muted-foreground">{t.also}</span>}
                </dt>
                <dd className="text-muted-foreground">
                  {t.means}
                  {t.page && (
                    <>
                      {" "}
                      <Link href={seoPath(site, t.page)} className="whitespace-nowrap text-primary hover:underline" aria-label={`See ours: ${t.term}`}>
                        See ours
                      </Link>
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
