"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { switchFeature } from "@/app/(app)/settings/actions";
import type { FeatureStop } from "@/lib/access/open-work";
import { Block, Columns } from "@/components/app/page";
import { StatusPill } from "@/components/app/status-pill";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import type { FeatureState } from "@/lib/access/resolve";
import { dayLabel } from "@/lib/dates";
import { errorText } from "@/lib/user-error";
import { featureDef, FEATURES, moduleDef, type FeatureKey, type ModuleKey } from "@/modules";

/** The owner's switches, by app. Only what the package holds can be switched; the rest is shown when the platform wants it asked for. */
export function FeaturesPart({ states, showMore, support, edit }: { states: FeatureState[]; /** Also list what the package does not have. */ showMore: boolean; support: string; edit: boolean }) {
  const [, start] = useTransition();
  const [shown, flip] = useOptimistic(states, (now, n: { key: FeatureKey; on: boolean }) => now.map((s) => (s.key === n.key ? { ...s, on: n.on, why: n.on ? ("package" as const) : ("owner_off" as const) } : s)));
  const [stop, setStop] = useState<(FeatureStop & { label: string }) | null>(null);
  const of = new Map(shown.map((s) => [s.key, s]));

  const change = (key: FeatureKey, on: boolean, undo = true) =>
    start(async () => {
      flip({ key, on });
      try {
        const r = await switchFeature(key, on);
        const { label } = featureDef(key);
        if ("stop" in r) return setStop({ ...r.stop, label });
        toast.success(`${label} ${on ? "is on" : "is off"}`, {
          description: on ? "It is in the menu now, for everyone whose role allows it." : `${r.also.length ? `${r.also.join(" and ")} went off with it. ` : ""}Nothing was deleted: switch it on again to get it all back.`,
          action: undo ? { label: "Undo", onClick: () => change(key, !on, false) } : undefined,
        });
      } catch (e) {
        toast.error(errorText(e));
      }
    });

  const blocks = [...new Set(FEATURES.map((f) => f.module))].flatMap((m: ModuleKey) => {
    const list = FEATURES.filter((f) => f.module === m && (of.get(f.key)!.allowed || showMore));
    if (!list.length) return [];
    const node = (
      <Block title={moduleDef(m).label} flush>
        <ul className="divide-y">
          {list.map((f) => {
            const s = of.get(f.key)!;
            const waits = s.allowed && s.why === "needs";
            return (
              <li key={f.key} className="flex items-center gap-4 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <label htmlFor={`f-${f.key}`} className="flex flex-wrap items-center gap-2 text-sm font-medium text-heading">
                    {f.label}
                    {s.until && <StatusPill tone="pending">Free to try until {dayLabel(s.until)}</StatusPill>}
                  </label>
                  <p className="text-xs text-muted-foreground">{f.adds}</p>
                  {waits && <p className="text-xs text-warning-fg">Needs {featureDef(s.needs!).label.toLowerCase()}. Switch that on first.</p>}
                </div>
                {s.allowed ? (
                  <Switch id={`f-${f.key}`} checked={s.on} disabled={!edit || waits} onCheckedChange={(v) => change(f.key, v)} />
                ) : (
                  <a href={`mailto:${support}?subject=${encodeURIComponent(`Please add ${f.label}`)}`} className="text-sm font-medium text-primary hover:underline">
                    Ask for this
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      </Block>
    );
    return [{ key: m as string, size: list.length + 1, node }];
  });

  return (
    <div className="grid max-w-[78rem] gap-3">
      <Columns blocks={blocks} />
      <p className="text-xs text-muted-foreground">Invoices, payments, bills, expenses and the books are always on.</p>
      <Dialog open={!!stop} onOpenChange={(o) => !o && setStop(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{stop?.label} stays on for now</DialogTitle>
            <DialogDescription>{stop?.why}</DialogDescription>
          </DialogHeader>
          <ul className="divide-y rounded-lg border text-sm">
            {stop?.list.map((x) => (
              <li key={x.href}>
                <Link href={x.href} className="block px-3 py-1.5 font-medium text-primary hover:bg-muted">
                  {x.label}
                </Link>
              </li>
            ))}
            {!!stop?.more && <li className="px-3 py-1.5 text-muted-foreground">and {stop.more} more</li>}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}
