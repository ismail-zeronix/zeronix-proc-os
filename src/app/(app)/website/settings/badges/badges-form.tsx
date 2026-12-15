"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { BadgeRow } from "@/lib/website/badges";
import { BADGE_COLORS, type BadgeColor } from "@/lib/website/contract";
import { cn } from "@/lib/utils";
import { deleteBadgeAction, saveBadgeAction } from "../../review-actions";

/** Close to the site's colours (website/src/lib/badges.ts), for the preview here. */
export const BADGE_PREVIEW: Record<BadgeColor, string> = {
  red: "bg-red-600 text-white",
  orange: "bg-orange-700 text-white",
  green: "bg-emerald-700 text-white",
  purple: "bg-purple-900 text-white",
  navy: "bg-slate-900 text-white",
  gold: "bg-amber-400 text-slate-900",
  pink: "bg-pink-700 text-white",
  teal: "bg-teal-700 text-white",
};

export function BadgeChip({ label, color, className }: { label: string; color: BadgeColor; className?: string }) {
  return <span className={cn("inline-flex h-5 items-center rounded px-1.5 text-[0.6875rem] font-bold tracking-wide uppercase", BADGE_PREVIEW[color], className)}>{label || "Badge"}</span>;
}

type Draft = { id?: number; label: string; color: BadgeColor; sort: number; products?: number };

function BadgeLine({ badge, onDone }: { badge: Draft; onDone: () => void }) {
  const [b, setB] = useState(badge);
  const [pending, start] = useTransition();
  const dirty = b.label !== badge.label || b.color !== badge.color || b.sort !== badge.sort || !badge.id;
  const save = () =>
    start(async () => {
      const res = await saveBadgeAction({ id: b.id, label: b.label, color: b.color, sort: b.sort });
      if (res.error !== undefined) return void toast.error(res.error);
      toast.success("Badge saved");
      onDone();
    });
  const remove = () =>
    start(async () => {
      if (!b.id) return onDone();
      if (badge.products && !confirm(`"${badge.label}" is on ${badge.products} products. Delete it and take it off them?`)) return;
      const res = await deleteBadgeAction(b.id);
      if (res.error !== undefined) return void toast.error(res.error);
      toast.success("Badge deleted");
      onDone();
    });
  return (
    <li className="grid grid-cols-[6rem_1fr_7rem_4rem_auto] items-center gap-2">
      <BadgeChip label={b.label} color={b.color} className="justify-self-start" />
      <Input aria-label="Name" value={b.label} maxLength={24} onChange={(e) => setB({ ...b, label: e.target.value })} placeholder="Hot" className="h-8" />
      <NativeSelect aria-label="Colour" value={b.color} onChange={(e) => setB({ ...b, color: e.target.value as BadgeColor })} className="h-8">
        {BADGE_COLORS.map((c) => (
          <NativeSelectOption key={c} value={c}>
            {c[0].toUpperCase() + c.slice(1)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Input aria-label="Order" type="number" min={0} max={999} value={b.sort} onChange={(e) => setB({ ...b, sort: Number(e.target.value) || 0 })} className="h-8" />
      <div className="flex items-center gap-1">
        <Button size="sm" variant={dirty ? "default" : "outline"} disabled={!dirty} pending={pending} onClick={save}>
          Save
        </Button>
        <Button size="icon-sm" variant="ghost" disabled={pending} onClick={remove} aria-label={`Delete ${b.label || "badge"}`}>
          <Trash2 className="size-3.5" />
        </Button>
      </div>
      {badge.id ? <span className="col-span-5 -mt-1 pl-1 text-[0.6875rem] text-muted-foreground">On {badge.products ?? 0} products now</span> : null}
    </li>
  );
}

/** The badge list. "% OFF" is not in it: the site shows it by itself while a sale runs. */
export function BadgesForm({ badges }: { badges: BadgeRow[] }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const done = () => {
    setAdding(false);
    router.refresh();
  };
  return (
    <div className="grid gap-3 text-sm">
      <p className="text-xs text-muted-foreground">
        Up to 2 per product, each with an optional last day. Set them on the product page, or tick products in the Products list and use <span className="font-medium">Badge</span>. The red{" "}
        <BadgeChip label="12% off" color="red" /> badge shows by itself while a product&apos;s sale runs.
      </p>
      <div className="grid grid-cols-[6rem_1fr_7rem_4rem_auto] gap-2 text-xs font-medium text-muted-foreground">
        <span>Looks like</span>
        <span>Name</span>
        <span>Colour</span>
        <span>Order</span>
        <span />
      </div>
      <ul className="grid gap-2">
        {badges.map((b) => (
          <BadgeLine key={`${b.id}-${b.label}-${b.color}-${b.sort}`} badge={b} onDone={done} />
        ))}
        {adding && <BadgeLine badge={{ label: "", color: "orange", sort: (badges.at(-1)?.sort ?? 0) + 1 }} onDone={done} />}
      </ul>
      {!adding && (
        <Button size="sm" variant="outline" onClick={() => setAdding(true)} className="justify-self-start">
          <Plus className="size-3.5" /> Add badge
        </Button>
      )}
    </div>
  );
}
