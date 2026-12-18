"use client";

import { EyeOff, Lock, Search } from "lucide-react";
import { useState } from "react";
import { Block, DENSE } from "@/components/app/page";
import { SaveBar } from "@/components/app/save-bar";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SettingLock } from "@/lib/access/resolve";
import { fromText, type SettingType } from "@/modules/settings";
import { setAccessAction } from "../../actions";
import { useRun } from "../../use-run";

export interface LockRow {
  key: string;
  label: string;
  page: string;
  type: SettingType;
  options?: { value: string; label: string }[];
  unit?: string;
  /** The company's value now, as text. */
  now: string;
  feature?: string;
}

type Who = "company" | "fixed" | "hidden";
const whoOf = (l?: SettingLock | null): Who => (!l ? "company" : l.value !== undefined ? "fixed" : "hidden");
const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A setting's value in a few words. */
function shown(r: LockRow, text: string): string {
  const v = fromText(r, text);
  if (r.type === "switch") return v ? "On" : "Off";
  if (r.type === "list") return `${(v as string[]).length} in the list`;
  if (r.type === "days") return (v as string[]).map((d) => WEEK[Number(d)]).join(" ");
  if (r.type === "choice") return r.options?.find((o) => o.value === text)?.label ?? text;
  if (!text) return "Empty";
  return `${text}${r.unit ? ` ${r.unit}` : ""}`;
}

/** Only simple answers can be typed here; a list or days are fixed as the company has them now. */
function ValueField({ r, value, onChange }: { r: LockRow; value: string; onChange: (v: string) => void }) {
  if (r.type === "switch" || r.type === "choice")
    return (
      <NativeSelect size="sm" aria-label={`${r.label}: the fixed value`} value={value} onChange={(e) => onChange(e.target.value)} className="w-full">
        {(r.type === "switch" ? [{ value: "on", label: "On" }, { value: "off", label: "Off" }] : (r.options ?? [])).map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    );
  if (r.type === "list" || r.type === "days") return <span className="text-xs text-muted-foreground">As it is now: {shown(r, value)}</span>;
  return <Input aria-label={`${r.label}: the fixed value`} type={r.type === "time" ? "time" : "text"} value={value} onChange={(e) => onChange(e.target.value)} className="h-7" />;
}

/** Who decides each setting of one company: the company itself, a value fixed by the platform, or hidden from it. */
export function LocksEditor({ orgId, rows, locks }: { orgId: number; rows: LockRow[]; locks: Record<string, SettingLock> }) {
  const [draft, setDraft] = useState<Record<string, SettingLock | null>>({});
  const [q, setQ] = useState("");
  const [why, setWhy] = useState("");
  const [pending, go] = useRun();
  const lockOf = (k: string) => (k in draft ? draft[k] : locks[k]);
  const set = (k: string, l: SettingLock | null) => {
    const next = { ...draft, [k]: l };
    if (JSON.stringify(l ?? null) === JSON.stringify(locks[k] ?? null)) delete next[k];
    setDraft(next);
  };
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = rows.filter((r) => words.every((w) => `${r.label} ${r.page}`.toLowerCase().includes(w)));
  const pages = [...new Set(list.map((r) => r.page))];
  const save = () => {
    const merged: Record<string, SettingLock> = { ...locks };
    for (const [k, l] of Object.entries(draft)) {
      if (l) merged[k] = l;
      else delete merged[k];
    }
    go(() => setAccessAction(orgId, { locks: merged, reason: why }), "Saved. Their settings follow at once.", () => (setDraft({}), setWhy("")));
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a setting" aria-label="Find a setting" className="ps-8" />
        </div>
        <p className="text-xs text-muted-foreground">Fixed: the company sees it with a lock. Hidden: it does not see it at all. The tax number, the books and the company details are changed only in a support visit.</p>
      </div>
      <Block flush>
        <Table className={DENSE}>
          <TableHeader>
            <TableRow>
              <TableHead>Setting</TableHead>
              <TableHead>Theirs now</TableHead>
              <TableHead className="w-48">Who decides</TableHead>
              <TableHead className="w-56">Fixed value</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pages.flatMap((page) => [
              <TableRow key={page} className="bg-surface-sunken hover:bg-surface-sunken">
                <TableCell colSpan={4} className="py-1! text-xs font-medium text-muted-foreground">
                  {page}
                </TableCell>
              </TableRow>,
              ...list
                .filter((r) => r.page === page)
                .map((r) => {
                  const l = lockOf(r.key);
                  const who = whoOf(l);
                  return (
                    <TableRow key={r.key}>
                      <TableCell>
                        <span className="flex items-center gap-2 font-medium text-heading">
                          {r.label}
                          {who === "fixed" && <Lock className="size-3.5 text-muted-foreground" />}
                          {who === "hidden" && <EyeOff className="size-3.5 text-muted-foreground" />}
                          {r.key in draft && <span className="size-1.5 rounded-full bg-pending" title="Not saved yet" />}
                        </span>
                        {r.feature && <span className="block text-xs text-muted-foreground">With {r.feature}</span>}
                      </TableCell>
                      <TableCell>
                        <span className="block max-w-56 truncate">{shown(r, r.now)}</span>
                      </TableCell>
                      <TableCell>
                        <NativeSelect size="sm" aria-label={`Who decides ${r.label}`} value={who} onChange={(e) => set(r.key, e.target.value === "company" ? null : e.target.value === "hidden" ? { hidden: true } : { value: r.now })} className={`w-full ${who === "company" ? "" : "font-medium text-primary"}`}>
                          <NativeSelectOption value="company">The company</NativeSelectOption>
                          <NativeSelectOption value="fixed">Fixed by us</NativeSelectOption>
                          <NativeSelectOption value="hidden">Hidden from them</NativeSelectOption>
                        </NativeSelect>
                      </TableCell>
                      <TableCell>{who === "fixed" && l?.value !== undefined ? <ValueField r={r} value={l.value} onChange={(v) => set(r.key, { value: v })} /> : <span className="text-xs text-muted-foreground">–</span>}</TableCell>
                    </TableRow>
                  );
                }),
            ])}
            {!list.length && (
              <TableRow>
                <TableCell colSpan={4} className="text-muted-foreground">
                  No setting with these words.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Block>
      <SaveBar count={Object.keys(draft).length} pending={pending} disabled={why.trim().length < 3} onDiscard={() => (setDraft({}), setWhy(""))} onSave={save}>
        <Input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Reason (kept in the history)" aria-label="Reason for the change" className="w-full sm:w-72" />
      </SaveBar>
    </>
  );
}
