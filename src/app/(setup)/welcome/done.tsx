"use client";

import { ArrowRight, CheckCircle2 } from "lucide-react";
import { BrandLogo } from "@/components/brand/graphics";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import type { SetupResult } from "@/lib/onboarding/setup";

/** After the set-up: the links of the team, shown once, and what comes next. */
export function Done({ result, name, mail }: { result: SetupResult; name: string; mail: boolean }) {
  const made = result.invites.filter((i) => i.url);
  // a whole page load: the menu and the rights follow the new answers
  const open = (href: string) => window.location.assign(href);
  return (
    <main className="mx-auto grid min-h-svh max-w-xl content-center gap-4 p-4">
      <BrandLogo className="h-7 w-auto justify-self-start" />
      <div className="grid gap-3 rounded-lg border bg-card p-4">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-heading">
          <CheckCircle2 className="size-5 shrink-0 text-success-fg" /> {name} is ready
        </h1>
        {result.notes.map((n) => (
          <p key={n} className="text-sm">
            {n}
          </p>
        ))}
        {result.invites.length > 0 && (
          <div className="grid gap-2">
            <p className="text-sm font-medium text-heading">Your team</p>
            <ul className="divide-y rounded-lg border">
              {result.invites.map((i) => (
                <li key={i.email} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0 text-sm">
                    <p className="truncate font-medium">{i.name || i.email}</p>
                    <p className="text-xs text-muted-foreground">{i.problem ?? `${i.role}${i.emailed ? ", link emailed" : ""}`}</p>
                  </div>
                  {i.url && <CopyButton text={i.url} label="Copy link" />}
                </li>
              ))}
            </ul>
            {made.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {mail ? "Each link works once, for 72 hours." : "Send each person their link. It works once, for 72 hours."} It is not shown again; you can make a new one in Settings › People and roles.
              </p>
            )}
          </div>
        )}
        {result.moving && <p className="text-sm">Next: bring in your balances. You need the trial balance of your old system, as Excel or CSV.</p>}
        <div className="flex flex-wrap gap-2">
          {result.moving && (
            <Button onClick={() => open("/journals/opening")}>
              Bring in my balances <ArrowRight className="rtl:rotate-180" />
            </Button>
          )}
          <Button variant={result.moving ? "outline" : "default"} onClick={() => open("/")}>
            Open the app
          </Button>
        </div>
      </div>
    </main>
  );
}
