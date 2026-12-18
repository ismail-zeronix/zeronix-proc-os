"use client";

import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Block, DENSE } from "@/components/app/page";
import { SidePanel } from "@/components/app/side-panel";
import { StatusPill } from "@/components/app/status-pill";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FEATURES, MODULES } from "@/modules";
import { deletePackageAction, savePackageAction } from "../actions";
import { useRun } from "../use-run";

export interface PackRow {
  key: string;
  name: string;
  hint: string;
  price: number;
  features: string[];
  userLimit: number | null;
  storageMb: number | null;
  emailsPerDay: number | null;
  isActive: boolean;
  companies: number;
}

const txt = (n: number | null) => (n == null ? "" : String(n));
const num = (t: string) => (t.trim() ? Number(t) : null);
const BLANK: PackRow = { key: "", name: "", hint: "", price: 0, features: [], userLimit: 3, storageMb: 1024, emailsPerDay: 200, isActive: true, companies: 0 };

/** The list of packages, and one opened beside it to change. */
export function PackagesEditor({ packs, startNew }: { packs: PackRow[]; startNew: boolean }) {
  const [open, setOpen] = useState<PackRow | null>(startNew ? BLANK : null);
  return (
    <>
      <Block flush>
        <Table className={DENSE}>
          <TableHeader>
            <TableRow>
              <TableHead>Package</TableHead>
              <TableHead className="text-end">USD a month</TableHead>
              <TableHead>Features</TableHead>
              <TableHead className="text-end">People</TableHead>
              <TableHead className="text-end">Companies</TableHead>
              <TableHead>Offered</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {packs.map((p) => (
              <TableRow key={p.key} className="cursor-pointer" onClick={() => setOpen(p)}>
                <TableCell>
                  <button type="button" className="text-start font-medium text-heading outline-none hover:underline focus-visible:underline">
                    {p.name}
                  </button>
                  {p.hint && <span className="block text-xs text-muted-foreground">{p.hint}</span>}
                </TableCell>
                <TableCell className="text-end tabular-nums">{p.price.toLocaleString("en-US", { minimumFractionDigits: 2 })}</TableCell>
                <TableCell>{p.features.length === FEATURES.length ? "All" : p.features.length ? `${p.features.length} of ${FEATURES.length}` : "Accounts only"}</TableCell>
                <TableCell className="text-end tabular-nums">{p.userLimit ?? "Any"}</TableCell>
                <TableCell className="text-end tabular-nums">{p.companies}</TableCell>
                <TableCell>{p.isActive ? <StatusPill tone="success">Yes</StatusPill> : <StatusPill tone="neutral">No</StatusPill>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Block>
      <Button variant="outline" className="w-fit" onClick={() => setOpen(BLANK)}>
        <Plus /> Package
      </Button>
      {open && <PackPanel key={open.key || "new"} pack={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function PackPanel({ pack, onClose }: { pack: PackRow; onClose: () => void }) {
  const [f, setF] = useState({ name: pack.name, hint: pack.hint, price: String(pack.price), people: txt(pack.userLimit), storage: txt(pack.storageMb), emails: txt(pack.emailsPerDay), isActive: pack.isActive });
  const [features, setFeatures] = useState(new Set(pack.features));
  const [forAll, setForAll] = useState(true);
  const [pending, go] = useRun();
  // the address ?new=1 is used once
  useEffect(() => {
    if (location.search.includes("new=1")) history.replaceState(null, "", location.pathname);
  }, []);
  const tick = (key: string, on: boolean) => {
    const next = new Set(features);
    if (on) {
      next.add(key);
      // what it needs comes along
      for (let n = FEATURES.find((x) => x.key === key)?.needs; n; n = FEATURES.find((x) => x.key === n)?.needs) next.add(n);
    } else {
      next.delete(key);
      for (const x of FEATURES) if (x.needs === key) next.delete(x.key);
    }
    setFeatures(next);
  };
  const save = () =>
    go(
      () => savePackageAction({ key: pack.key, name: f.name, hint: f.hint, price: Number(f.price || 0), features: [...features], userLimit: num(f.people), storageMb: num(f.storage), emailsPerDay: num(f.emails), isActive: f.isActive, forAll }),
      (r) => (pack.key ? (forAll && r.companies ? `Saved, also for its ${r.companies} companies` : "Saved") : "Package added"),
      onClose,
    );
  return (
    <SidePanel
      open
      onClose={onClose}
      title={pack.key ? pack.name : "New package"}
      hint={pack.key ? `${pack.companies} ${pack.companies === 1 ? "company has" : "companies have"} it` : "Name it, give it a price and choose what is in it."}
      footer={
        <>
          {pack.key && !pack.companies && (
            <Button variant="ghost" className="me-auto text-danger-fg" pending={pending} onClick={() => go(() => deletePackageAction(pack.key), "Package removed", onClose)}>
              Remove
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button pending={pending} disabled={f.name.trim().length < 2} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <div className="grid grid-cols-[1fr_7rem] gap-2">
          <div className="grid gap-1">
            <Label htmlFor="pk-name">Name</Label>
            <Input id="pk-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="pk-price">USD a month</Label>
            <Input id="pk-price" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/[^\d.]/g, "") })} className="text-end" />
          </div>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="pk-hint">In one line</Label>
          <Input id="pk-hint" value={f.hint} onChange={(e) => setF({ ...f, hint: e.target.value })} maxLength={200} placeholder="Adds orders, delivery notes and stock" />
        </div>
        <div className="grid gap-1.5">
          <p className="text-sm font-medium text-heading">What is in it</p>
          <p className="text-xs text-muted-foreground">Invoices, payments, bills, expenses and the books are in every package.</p>
          {MODULES.filter((m) => FEATURES.some((x) => x.module === m.key)).map((m) => (
            <fieldset key={m.key} className="grid gap-1">
              <legend className="mb-0.5 text-xs font-medium text-muted-foreground">{m.label}</legend>
              {FEATURES.filter((x) => x.module === m.key).map((x) => (
                <label key={x.key} className="flex items-start gap-2 text-sm">
                  <Checkbox className="mt-0.5" checked={features.has(x.key)} onCheckedChange={(v) => tick(x.key, !!v)} />
                  <span>
                    {x.label}
                    <span className="block text-xs text-muted-foreground">{x.adds}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["people", "People"],
              ["storage", "Storage, MB"],
              ["emails", "Emails a day"],
            ] as const
          ).map(([k, label]) => (
            <div key={k} className="grid gap-1">
              <Label htmlFor={`pk-${k}`} className="text-xs">
                {label}
              </Label>
              <Input id={`pk-${k}`} inputMode="numeric" placeholder="No limit" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, "") })} />
            </div>
          ))}
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            <span className="font-medium text-heading">Offered</span>
            <span className="block text-xs text-muted-foreground">Off: companies that have it keep it, new ones cannot get it.</span>
          </span>
          <Switch checked={f.isActive} onCheckedChange={(v) => setF({ ...f, isActive: v })} />
        </label>
        {pack.key && pack.companies > 0 && (
          <fieldset className="grid gap-1.5 rounded-lg border p-2.5 text-sm">
            <legend className="px-1 text-xs font-medium text-muted-foreground">The {pack.companies} companies that have it</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name="pk-for" checked={forAll} onChange={() => setForAll(true)} className="accent-primary" /> Get the change too
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="pk-for" checked={!forAll} onChange={() => setForAll(false)} className="accent-primary" /> Keep what they have; only new companies get it
            </label>
          </fieldset>
        )}
      </div>
    </SidePanel>
  );
}
