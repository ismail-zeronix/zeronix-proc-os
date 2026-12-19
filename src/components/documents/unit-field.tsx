"use client";

import { baseQty, unitLabel, type LineUnit, type UnitChoice } from "@/lib/item-units";
import type { PickedItem } from "@/lib/items-data";

/** What a line of a form knows about units: the one it is in, and the ones its item has. */
export interface LineUnits extends LineUnit {
  units?: UnitChoice[];
}

/** The unit a picked item starts in: the one whose barcode was scanned, otherwise its own. */
export const pickedUnit = (it: PickedItem): UnitChoice => it.units.find((u) => u.name === it.scanned) ?? it.units[0] ?? { name: it.unit, per: 1, salePrice: it.salePrice, purchasePrice: it.purchasePrice };

/** The unit fields of a line that takes this item. */
export const unitsOf = (it: PickedItem): Required<LineUnits> => {
  const u = pickedUnit(it);
  return { units: it.units, unit: u.name, unitPer: u.per };
};

/** A line that lets go of its item has no unit to count in. */
export const NO_UNITS: LineUnits = { units: undefined, unit: "", unitPer: 1 };

/** The unit fields a line is saved and printed with. */
export const unitSent = (l: LineUnits): { unit: string; unitPer: number } => ({ unit: l.unit || l.units?.[0]?.name || "", unitPer: l.unitPer ?? 1 });

/** The unit the line is in, with its prices; one the item no longer has keeps its name, without prices. */
const unitNow = (l: LineUnits): UnitChoice => {
  const per = l.unitPer ?? 1;
  return l.units?.find((u) => u.per === per && (!l.unit || u.name === l.unit)) ?? { name: l.unit ?? "", per, salePrice: null, purchasePrice: null };
};

/**
 * The unit of a line whose item comes in more than one: piece, carton, pallet. Beside it, what the line comes to in the
 * item's own unit, which is what stock counts. Nothing at all for an item with one unit.
 */
export function UnitField({ line, qty, locked, onChange }: { line: LineUnits; qty: number; /** Why the unit stays, when it does. */ locked?: string; onChange: (to: UnitChoice, from: UnitChoice) => void }) {
  const units = line.units ?? [];
  const now = unitNow(line);
  const known = units.includes(now);
  if (units.length < 2 && (known || now.per === 1)) return null;
  const own = units[0]?.name ?? "";
  const all = known ? units : [...units, now];
  return (
    <span className="inline-flex items-center gap-1">
      <select
        aria-label="Unit"
        title={locked ?? "The unit this line is in"}
        disabled={!!locked}
        value={all.indexOf(now)}
        onChange={(e) => onChange(all[Number(e.target.value)], now)}
        className="h-5 max-w-40 max-sm:h-7 cursor-pointer rounded border border-input bg-transparent px-1 text-[11px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-70"
      >
        {all.map((u, i) => (
          <option key={i} value={i}>
            {unitLabel(u, own)}
          </option>
        ))}
      </select>
      {now.per !== 1 && qty > 0 && (
        <span className="tabular-nums">
          = {baseQty({ qty, unitPer: now.per })} {own}
        </span>
      )}
    </span>
  );
}
