"use client";

import { ArrowLeft, ChevronRight, CircleHelp, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { saveSettings } from "@/app/(app)/settings/actions";
import { SaveBar } from "@/components/app/save-bar";
import { useSave } from "@/components/app/use-save";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import type { FeatureKey, Right } from "@/modules";
import { settingsFor, type SettingsPage } from "@/modules/settings";
import { useDrafts } from "./drafts";
import { BACK_KEY } from "./back-key";

const within = (needle: string, ...text: (string | undefined)[]) => text.join(" ").toLowerCase().includes(needle);

/** What the search finds: pages, cards that are more than a row, and single settings. */
function search(pages: SettingsPage[], q: string): { href: string; label: string; page: string }[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  return pages.flatMap((p) => {
    const at = `/settings/${p.key}`;
    return [
      ...(within(needle, p.label, p.words) ? [{ href: at, label: p.label, page: p.group }] : []),
      ...p.cards.flatMap((c) => [
        ...(c.part && c.title && within(needle, c.title, c.words) ? [{ href: `${at}?find=${c.key}`, label: c.title, page: p.label }] : []),
        ...(c.settings ?? []).filter((s) => within(needle, s.label, s.hint, s.words)).map((s) => ({ href: `${at}?find=${s.key}`, label: s.label, page: p.label })),
      ]),
    ];
  });
}

/**
 * The frame of Settings: one list of subjects, one page for each, and a search that finds any setting. It takes the place
 * of the app's menu while it is open, and is drawn from src/modules/settings.ts with what this person may see.
 */
export function SettingsFrame({ rights, features, hidden, children }: { rights: Right[]; features: FeatureKey[]; /** Settings the platform keeps from the company. */ hidden: string[]; children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [leave, setLeave] = useState(false);
  const { values: drafts, clear } = useDrafts();
  const [pending, save] = useSave();
  const pages = useMemo(() => settingsFor({ rights: new Set(rights), features: new Set(features) }, new Set(hidden)), [rights, features, hidden]);
  const open = pages.find((p) => path === `/settings/${p.key}`);
  const found = search(pages, q);
  const groups = [...new Set(pages.map((p) => p.group))];
  const count = Object.keys(drafts).length;

  useEffect(() => {
    if (!count) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [count]);
  // nothing typed here waits for the next visit
  useEffect(() => clear, [clear]);

  const back = () => router.push(sessionStorage.getItem(BACK_KEY) ?? "/");

  return (
    <div className="flex min-h-[calc(100svh-var(--frame-top,0px))] w-full">
      <aside className={`${open ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-e bg-card pt-[env(safe-area-inset-top)] md:sticky md:top-(--frame-top,0px) md:h-[calc(100svh-var(--frame-top,0px))] md:w-[13.5rem]`}>
        <div className="grid gap-2 px-3 pt-2.5 pb-2">
          <button type="button" onClick={() => (count ? setLeave(true) : back())} className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
            <ArrowLeft className="size-4 rtl:rotate-180" /> Back to the app
          </button>
          <Link href="/settings" className="w-fit rounded-md text-base font-semibold text-heading outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            Settings
          </Link>
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setQ("");
                if (e.key === "Enter" && found[0]) {
                  router.push(found[0].href);
                  setQ("");
                }
              }}
              placeholder="Find a setting"
              aria-label="Find a setting"
              className="ps-8"
            />
          </div>
        </div>
        <nav aria-label="Settings" className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3">
          {q.trim() ? (
            <ul className="grid gap-0.5">
              {found.map((f) => (
                <li key={f.href}>
                  <Link href={f.href} onClick={() => setQ("")} className="block rounded-lg px-2.5 py-1.5 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                    <span className="block text-sm font-medium text-heading">{f.label}</span>
                    <span className="block text-xs text-muted-foreground">{f.page}</span>
                  </Link>
                </li>
              ))}
              {!found.length && <li className="px-2.5 py-2 text-sm text-muted-foreground">Nothing is called that. Try another word, such as “logo” or “due days”.</li>}
            </ul>
          ) : (
            groups.map((g) => (
              <div key={g} className="mt-2 first:mt-0">
                <p className="px-2 pb-0.5 text-[0.6875rem] font-medium text-muted-foreground">{g}</p>
                <ul className="grid gap-px">
                  {pages
                    .filter((p) => p.group === g)
                    .map((p) => {
                      const on = p.key === open?.key;
                      return (
                        <li key={p.key}>
                          <Link href={`/settings/${p.key}`} aria-current={on ? "page" : undefined} className={`flex min-h-[1.875rem] items-center gap-2 rounded-md px-2 text-[0.8125rem] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11 max-md:text-sm ${on ? "bg-selected font-medium text-primary" : "text-foreground hover:bg-muted"}`}>
                            <p.icon className="size-4 shrink-0" />
                            <span className="truncate">{p.label}</span>
                            <ChevronRight className="ms-auto size-4 text-muted-foreground md:hidden rtl:rotate-180" />
                          </Link>
                        </li>
                      );
                    })}
                </ul>
              </div>
            ))
          )}
        </nav>
        {/* a tab of its own: what is typed here and not saved stays */}
        <Link href="/help" target="_blank" className="flex h-10 shrink-0 items-center gap-2 border-t px-3.5 text-[0.8125rem] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
          <CircleHelp className="size-4 shrink-0 text-muted-foreground" aria-hidden /> Help
        </Link>
      </aside>
      <main className={`${open ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>
        {open && (
          <Link href="/settings" className="sticky top-(--frame-top,0px) z-20 flex h-11 w-full shrink-0 items-center gap-1.5 border-b bg-card px-3 text-sm font-medium text-heading md:hidden">
            <ArrowLeft className="size-4 rtl:rotate-180" /> Settings
          </Link>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-3 pb-20 md:p-4 md:pb-20">
          {children}
          <SaveBar count={count} pending={pending} onDiscard={clear} onSave={() => save(() => saveSettings(drafts), "Saved", { after: clear })} />
        </div>
      </main>
      <AlertDialog open={leave} onOpenChange={setLeave}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save the changes?</AlertDialogTitle>
            <AlertDialogDescription>{count === 1 ? "One answer is typed but not saved." : `${count} answers are typed but not saved.`}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={back}>Leave without saving</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                save(() => saveSettings(drafts), "Saved", {
                  after: () => {
                    clear();
                    back();
                  },
                })
              }
            >
              Save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
