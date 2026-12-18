"use client";

import { Lock } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { saveSettings } from "@/app/(app)/settings/actions";
import { Block, Columns, Page, PageHead } from "@/components/app/page";
import { dayLabel } from "@/lib/dates";
import type { LastChange, Shown } from "@/lib/settings/values";
import { errorText } from "@/lib/user-error";
import { SETTINGS, type SettingDef, type SettingsCard, type SettingValue } from "@/modules/settings";
import { useDrafts } from "./drafts";
import { SettingRow } from "./setting-row";

/** Saved the moment they are answered, with Undo. What is typed waits for the bar at the bottom. */
const AT_ONCE = new Set(["switch", "choice", "list", "days"]);

// a box of text takes about three rows
const weight = (d: SettingDef, s: Shown) => (d.type === "textarea" ? 3 : d.type === "list" ? 1.6 + (s.value as string[]).length / 6 : d.hint || s.lock ? 1.4 : 1);

interface Props {
  page: string;
  /** The cards this person sees on it, by key. */
  cards: { key: string; settings: string[] }[];
  values: Record<string, Shown>;
  changed: Record<string, LastChange>;
  /** Cards with a component of their own, drawn by the server. */
  parts: Record<string, React.ReactNode>;
  /** The person may look but not change. */
  see: boolean;
}

/** One settings page: its cards in two columns, drawn from the list in src/modules/settings.ts. */
export function SettingsPageView({ page: key, cards, values, changed, parts, see }: Props) {
  const page = SETTINGS.find((p) => p.key === key)!;
  const { values: drafts, put } = useDrafts();
  const [shown, showNow] = useOptimistic(values, (now, next: Record<string, SettingValue>) => ({ ...now, ...Object.fromEntries(Object.entries(next).map(([k, value]) => [k, { ...now[k], value }])) }));
  const [, start] = useTransition();
  const lit = useLit();

  const send = (next: Record<string, SettingValue>, said: string, undo = true) =>
    start(async () => {
      showNow(next);
      try {
        const before = await saveSettings(next);
        toast.success(said, undo ? { action: { label: "Undo", onClick: () => send(before, "Put back", false) } } : undefined);
      } catch (e) {
        toast.error(errorText(e));
      }
    });

  const change = (d: SettingDef, v: SettingValue) => {
    if (AT_ONCE.has(d.type)) return send({ [d.key]: v }, `${d.label}: saved`);
    put(d.key, String(v) === String(values[d.key].value) ? undefined : v);
  };

  const blocks = cards.map((mine) => {
    const c: SettingsCard = page.cards.find((x) => x.key === mine.key)!;
    const defs = (c.settings ?? []).filter((s) => mine.settings.includes(s.key));
    const rows = defs.length > 0 && (
      <div className="divide-y">
        {defs.map((d) => {
          const s = shown[d.key];
          return <SettingRow key={d.key} def={{ ...d, options: d.options ?? s.options }} value={drafts[d.key] ?? s.value} lock={s.lock} onChange={(v) => change(d, v)} changed={d.key in drafts} lit={lit === d.key} />;
        })}
      </div>
    );
    const part = parts[c.key];
    const last = changed[c.key];
    return {
      key: c.key,
      size: c.size ?? 1 + defs.reduce((t, d) => t + weight(d, shown[d.key]), 0),
      node: (
        <div id={`setting-${c.key}`} className={`scroll-mt-16 rounded-lg transition-shadow duration-700 ${lit === c.key ? "ring-3 ring-ring/50" : ""}`}>
          {rows ? (
            <Block title={c.title} hint={c.hint} flush action={last && <LastChanged {...last} />}>
              {rows}
              {part && <div className="border-t">{part}</div>}
            </Block>
          ) : (
            part
          )}
        </div>
      ),
    };
  });

  return (
    <Page narrow={!page.wide}>
      <PageHead title={page.label} hint={page.hint} />
      {see && (
        <p className="flex items-center gap-2 rounded-lg bg-info-subtle px-3 py-1.5 text-sm text-info-fg">
          <Lock className="size-4 shrink-0" /> You can look at this page. The owner or an admin changes it.
        </p>
      )}
      {page.wide ? blocks.map((b) => <div key={b.key}>{b.node}</div>) : <Columns blocks={blocks} />}
    </Page>
  );
}

function LastChanged({ by, at }: LastChange) {
  return (
    <span className="text-xs text-muted-foreground" title={new Date(at).toLocaleString("en-GB")} suppressHydrationWarning>
      Changed {dayLabel(at.slice(0, 10)).toLowerCase()}
      {by && ` by ${by}`}
    </span>
  );
}

/** The setting the search led to (?find=…): scrolled to and lit for a moment. */
function useLit(): string {
  const find = useSearchParams().get("find") ?? "";
  const [over, setOver] = useState("");
  useEffect(() => {
    if (!find) return;
    document.getElementById(`setting-${find}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    const t = setTimeout(() => setOver(find), 2400);
    return () => {
      clearTimeout(t);
      setOver("");
    };
  }, [find]);
  return find === over ? "" : find;
}
