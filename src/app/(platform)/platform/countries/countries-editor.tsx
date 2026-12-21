"use client";

import { DateField } from "@/components/date-field";
import { useState } from "react";
import { Block, DENSE } from "@/components/app/page";
import { SidePanel } from "@/components/app/side-panel";
import { StatusPill } from "@/components/app/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CountryCode } from "@/lib/countries";
import { longDay } from "@/lib/quotation";
import { saveCountryAction } from "../actions";
import { useRun } from "../use-run";

interface Row {
  code: CountryCode;
  name: string;
  currency: string;
  example: string;
  timezone: string;
  taxLine: string;
  /** What else the country brings, to read in the panel. */
  facts: [string, string][];
  isOffered: boolean;
  checkedBy: string;
  checkedOn: string | null;
  companies: number;
}

/** The list of countries, and one opened beside it. Its rules are part of the program: here they are read, not typed. */
export function CountriesEditor({ rows, today }: { rows: Row[]; today: string }) {
  const [open, setOpen] = useState<Row | null>(null);
  return (
    <>
      <Block flush>
        <Table className={DENSE}>
          <TableHeader>
            <TableRow>
              <TableHead>Country</TableHead>
              <TableHead>Currency</TableHead>
              <TableHead>Written as</TableHead>
              <TableHead>Time zone</TableHead>
              <TableHead>Tax</TableHead>
              <TableHead>Accountant&apos;s check</TableHead>
              <TableHead className="text-end">Companies</TableHead>
              <TableHead>Offered</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.code} className="cursor-pointer" onClick={() => setOpen(c)}>
                <TableCell>
                  <button type="button" className="text-start font-medium text-heading outline-none hover:underline focus-visible:underline">
                    {c.name}
                  </button>
                </TableCell>
                <TableCell>{c.currency}</TableCell>
                <TableCell className="tabular-nums">{c.example}</TableCell>
                <TableCell>{c.timezone}</TableCell>
                <TableCell>{c.taxLine}</TableCell>
                <TableCell>{c.checkedOn ? <StatusPill tone="success">{longDay(c.checkedOn)}</StatusPill> : <StatusPill tone="warning">Not yet</StatusPill>}</TableCell>
                <TableCell className="text-end tabular-nums">{c.companies}</TableCell>
                <TableCell>{c.isOffered ? <StatusPill tone="success">Yes</StatusPill> : <StatusPill tone="neutral">No</StatusPill>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Block>
      {open && <CountryPanel key={open.code} c={open} today={today} onClose={() => setOpen(null)} />}
    </>
  );
}

function CountryPanel({ c, today, onClose }: { c: Row; today: string; onClose: () => void }) {
  const [f, setF] = useState({ isOffered: c.isOffered, checkedBy: c.checkedBy, checkedOn: c.checkedOn ?? "" });
  const [pending, go] = useRun();
  return (
    <SidePanel
      open
      onClose={onClose}
      title={c.name}
      hint={`${c.companies} ${c.companies === 1 ? "company" : "companies"} · ${c.currency} · ${c.taxLine}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button pending={pending} onClick={() => go(() => saveCountryAction({ code: c.code, isOffered: f.isOffered, checkedBy: f.checkedBy, checkedOn: f.checkedOn || null }), "Saved", onClose)}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            <span className="font-medium text-heading">Offered</span>
            <span className="block text-xs text-muted-foreground">Off: its companies go on working, new ones cannot be made there.</span>
          </span>
          <Switch checked={f.isOffered} onCheckedChange={(v) => setF({ ...f, isOffered: v })} />
        </label>
        <fieldset className="grid gap-2 rounded-lg border p-2.5">
          <legend className="px-1 text-xs font-medium text-muted-foreground">Accountant&apos;s check</legend>
          <div className="grid grid-cols-[1fr_9.5rem] gap-2">
            <div className="grid gap-1">
              <Label htmlFor="ct-by">Checked by</Label>
              <Input id="ct-by" value={f.checkedBy} onChange={(e) => setF({ ...f, checkedBy: e.target.value })} maxLength={120} placeholder="Name and firm" />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="ct-on">On</Label>
              <DateField id="ct-on" max={today} value={f.checkedOn} onChange={(e) => setF({ ...f, checkedOn: e.target.value })} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Fill this in once an accountant has looked at the codes, the return boxes and the papers. Until then every company here is told on its VAT return to have it checked.</p>
        </fieldset>
        <dl className="grid gap-2 text-sm">
          {c.facts.map(([k, v]) => (
            <div key={k} className="grid gap-0.5">
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </SidePanel>
  );
}
