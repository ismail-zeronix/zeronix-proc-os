"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { saveNumbers } from "@/app/(app)/settings/actions";
import { Block, DENSE } from "@/components/app/page";
import { PhoneList, PhoneRow } from "@/components/app/phone-list";
import { SidePanel } from "@/components/app/side-panel";
import { useSave } from "@/components/app/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatNumber, formatProblem, stemOf, type NumberFormat } from "@/lib/doc-number-format";
import type { SeriesRow } from "@/lib/doc-numbers";

const yearWords = (x: SeriesRow, year: NumberFormat["year"]) => (year === "yyyy" ? String(x.fiscalYear) : year === "yy" ? String(x.fiscalYear).slice(-2) : "No");

/** Every document's numbers in one table; changing one opens beside it. */
export function NumbersPart({ list, edit }: { list: SeriesRow[]; edit: boolean }) {
  const [open, setOpen] = useState<SeriesRow | null>(null);
  return (
    <>
      <Block flush>
        <PhoneList>
          {list.map((x) => (
            <PhoneRow key={x.key} title={x.label} value={formatNumber(x, x.fiscalYear, x.next)} hint={x.yearly ? "Starts again every year" : "Never starts again"} side={edit ? <Pencil className="ms-auto size-4" aria-label="Change" /> : undefined} onClick={edit ? () => setOpen(x) : undefined} />
          ))}
        </PhoneList>
        <Table className={`max-md:hidden ${DENSE}`}>
          <TableHeader>
            <TableRow>
              <TableHead>Document</TableHead>
              <TableHead>Next number</TableHead>
              <TableHead>Last used</TableHead>
              <TableHead>Starts with</TableHead>
              <TableHead>Year in it</TableHead>
              <TableHead>Digits</TableHead>
              <TableHead>Starts again</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">Change</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((x) => (
              <TableRow key={x.key} onClick={edit ? () => setOpen(x) : undefined} className={edit ? "cursor-pointer" : ""}>
                <TableCell className="font-medium text-heading">{x.label}</TableCell>
                <TableCell className="font-medium text-primary">{formatNumber(x, x.fiscalYear, x.next)}</TableCell>
                <TableCell className="text-muted-foreground">{x.last ?? "–"}</TableCell>
                <TableCell>{x.prefix || "–"}</TableCell>
                <TableCell>{yearWords(x, x.year)}</TableCell>
                <TableCell>{x.digits}</TableCell>
                <TableCell>{x.yearly ? "Every year" : "Never"}</TableCell>
                <TableCell className="py-0.5! text-end">
                  {edit && (
                    <Button variant="ghost" size="icon-sm" aria-label={`Change ${x.label.toLowerCase()} numbers`}>
                      <Pencil />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Block>
      {open && <NumberPanel key={open.key} row={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function NumberPanel({ row, onClose }: { row: SeriesRow; onClose: () => void }) {
  const [f, setF] = useState({ prefix: row.prefix, year: row.year, digits: row.digits, yearly: row.yearly, next: row.next });
  const [why, setWhy] = useState("");
  const [pending, save] = useSave();
  const show = (n: number) => formatNumber(f, row.fiscalYear, n);
  const same = stemOf(f, row.fiscalYear) === stemOf(row, row.fiscalYear);
  // only what would really be wrong; the server checks the same, and that the number is free
  const wrong = formatProblem(f) ?? (f.next < 1 ? "The next number must be 1 or more." : "");
  const gap = row.tax && same ? f.next - row.next : 0;
  const changed = f.prefix !== row.prefix || f.year !== row.year || f.digits !== row.digits || f.yearly !== row.yearly || f.next !== row.next;
  return (
    <SidePanel
      open
      onClose={onClose}
      title={`${row.label} numbers`}
      hint="You can change this at any time. Issued papers keep their number."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button pending={pending} disabled={!changed || !!wrong || (gap > 0 && why.trim().length < 3)} onClick={() => save(() => saveNumbers(row.key, { ...f, reason: why.trim() || undefined }), (n) => `The next ${row.label.toLowerCase()} will be ${n}`, { after: onClose })}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <div className="rounded-lg bg-surface-sunken px-3 py-2 text-center">
          <p className="text-xs text-muted-foreground">The next {row.label.toLowerCase()} will be</p>
          <p className="text-xl font-semibold break-all text-heading tabular-nums">{show(f.next)}</p>
          <p className="text-xs text-muted-foreground">
            then {show(f.next + 1)}, {show(f.next + 2)}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1">
            <Label htmlFor="n-prefix">Starts with</Label>
            <Input id="n-prefix" value={f.prefix} maxLength={12} onChange={(e) => setF({ ...f, prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9/.\-_]/g, "") })} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="n-year">Year</Label>
            <NativeSelect id="n-year" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value as NumberFormat["year"], yearly: f.yearly && e.target.value !== "none" })} className="w-full">
              <NativeSelectOption value="yyyy">{yearWords(row, "yyyy")}</NativeSelectOption>
              <NativeSelectOption value="yy">{yearWords(row, "yy")}</NativeSelectOption>
              <NativeSelectOption value="none">No year</NativeSelectOption>
            </NativeSelect>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="n-next">Next number</Label>
            <Input id="n-next" inputMode="numeric" value={f.next || ""} onChange={(e) => setF({ ...f, next: Number(e.target.value.replace(/\D/g, "").slice(0, 8)) })} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="n-digits">Digits</Label>
            <NativeSelect id="n-digits" value={String(f.digits)} onChange={(e) => setF({ ...f, digits: Number(e.target.value) })} className="w-full">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <NativeSelectOption key={n} value={String(n)}>
                  {n}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
        <label className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2 text-sm">
          <span>
            <span className="block font-medium text-heading">Start again at 1 every year</span>
            <span className="text-xs text-muted-foreground">On the first day of your financial year. The year must be in the number.</span>
          </span>
          <Switch checked={f.yearly} onCheckedChange={(yearly) => setF({ ...f, yearly, year: yearly && f.year === "none" ? "yyyy" : f.year })} />
        </label>
        {wrong && <p className="rounded-lg bg-danger-subtle px-3 py-2 text-sm text-danger-fg">{wrong}</p>}
        {gap > 0 && (
          <div className="grid gap-1.5 rounded-lg bg-warning-subtle px-3 py-2 text-sm">
            <Label htmlFor="n-why" className="text-warning-fg">
              This skips {gap} {gap === 1 ? "number" : "numbers"}. An auditor may ask why.
            </Label>
            <Textarea id="n-why" value={why} onChange={(e) => setWhy(e.target.value)} rows={2} maxLength={300} placeholder="For example: numbers used in the old system" />
          </div>
        )}
      </div>
    </SidePanel>
  );
}
