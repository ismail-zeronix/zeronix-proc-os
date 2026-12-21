"use client";

import { SearchSelect } from "@/components/search-select";
import { Ban, ChevronDown, Import, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMoney } from "@/components/app/company-context";
import { DENSE } from "@/components/app/page";
import { PickOne } from "@/components/app/pick-one";
import { useSave } from "@/components/app/use-save";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Does, Problem } from "@/lib/import-center/check";
import type { ImportField, ImportKind } from "@/lib/import-center/kinds";
import { resultWords } from "@/lib/import-center/words";
import { doImport, saveCell, saveColumns, saveImportOptions, skipRows, testImport, throwAwayFile } from "../actions";

type ColumnField = Pick<ImportField, "key" | "label" | "hint" | "required">;

/** Which column of the file is which field. Folded away once the needed ones are known. */
export function ColumnChoice({ id, headers, columns, missing, fields }: { id: number; headers: string[]; columns: Record<string, number>; missing: string[]; fields: ColumnField[] }) {
  const [pending, save] = useSave();
  const [open, setOpen] = useState(missing.length > 0);
  const used = new Set(Object.values(columns));
  const left = headers.filter((h, i) => h && !used.has(i));
  const choose = (key: string, v: string) => {
    const next = { ...columns };
    if (v === "") delete next[key];
    else next[key] = Number(v);
    save(() => saveColumns(id, next));
  };
  return (
    <section className="rounded-lg border bg-card">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-9 w-full flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-1.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="text-sm font-semibold text-heading">Columns</span>
        {missing.length ? (
          <span className="text-xs text-danger-fg">Choose the column for: {missing.join(", ")}</span>
        ) : (
          <span className="text-xs text-muted-foreground">
            {used.size} of {headers.filter(Boolean).length} used
            {left.length > 0 && `. Not used: ${left.slice(0, 6).join(", ")}${left.length > 6 ? ` and ${left.length - 6} more` : ""}`}
          </span>
        )}
        <ChevronDown className={`ms-auto size-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="grid gap-x-4 gap-y-2 border-t px-3 py-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {fields.map((f) => (
            <label key={f.key} className="grid min-w-0 gap-0.5 text-xs" title={f.hint}>
              <span className={f.required ? "font-medium text-heading" : "text-muted-foreground"}>
                {f.label}
                {f.required && " (needed)"}
              </span>
              <NativeSelect size="sm" className="w-full" disabled={pending} value={columns[f.key] ?? ""} onChange={(e) => choose(f.key, e.target.value)}>
                <NativeSelectOption value="">Not in the file</NativeSelectOption>
                {headers.map((h, i) => (
                  <NativeSelectOption key={i} value={i}>
                    {h || `Column ${i + 1}`}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
          ))}
        </div>
      )}
    </section>
  );
}

export function Options({ id, dates, update }: { id: number; /** null: the file has no dates. */ dates: "dmy" | "mdy" | null; /** null: not asked. */ update: boolean | null }) {
  const [pending, save] = useSave();
  return (
    <>
      {dates && (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          Dates are
          <PickOne
            value={dates}
            label="How dates are written"
            options={[
              ["dmy", "Day first"],
              ["mdy", "Month first"],
            ]}
            onChange={(v) => !pending && save(() => saveImportOptions(id, { dates: v }))}
          />
        </span>
      )}
      {update !== null && (
        <label className="flex items-center gap-1.5 text-xs">
          <Checkbox checked={update} disabled={pending} onCheckedChange={(v) => save(() => saveImportOptions(id, { update: v === true }))} />
          Change items I have already
        </label>
      )}
    </>
  );
}

export function SkipBad({ id, count }: { id: number; count: number }) {
  const [pending, save] = useSave();
  return (
    <Button variant="outline" size="sm" pending={pending} onClick={() => save(() => skipRows(id, "bad", true), `${count} skipped`)}>
      <Ban /> Skip {count === 1 ? "the row" : `all ${count} rows`} to fix
    </Button>
  );
}

export function ThrowAway({ id }: { id: number }) {
  const router = useRouter();
  const [pending, save] = useSave();
  return (
    <Button variant="ghost" size="sm" pending={pending} onClick={() => save(() => throwAwayFile(id), "The file is gone. Nothing was saved.", { after: () => router.push("/import") })}>
      <Trash2 /> Throw away
    </Button>
  );
}

/** Tries the whole import first, says what it would do, and does it only then. */
export function ImportButton({ id, kind, many, ready, bad, missing }: { id: number; kind: ImportKind; many: string; ready: number; bad: number; missing: boolean }) {
  const router = useRouter();
  const { money } = useMoney();
  const [pending, save] = useSave();
  const [result, setResult] = useState<Record<string, number> | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        pending={pending && !open}
        disabled={missing || bad > 0 || !ready}
        title={bad ? "First fix or skip the red rows" : undefined}
        onClick={() =>
          save(() => testImport(id), undefined, {
            after: (r) => {
              setResult(r);
              setOpen(true);
            },
          })
        }
      >
        <Import /> Import {ready.toLocaleString("en-US")} {many}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Import this file?</AlertDialogTitle>
            <AlertDialogDescription>We tried it, and it works. You can take it back later, as long as nothing uses it.</AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="grid gap-1 text-sm">{result && resultWords(kind, result, money).map((w) => <li key={w}>{w}</li>)}</ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Not yet</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={() =>
                save(
                  () => doImport(id),
                  (r) => resultWords(kind, r, money)[0] ?? "Imported",
                  { after: () => router.push(`/import#${kind}`) },
                )
              }
            >
              Import now
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export interface ShownRow {
  id: number;
  no: number;
  values: Record<string, string>;
  state: "bad" | "note" | "ok" | "skip";
  does: Does;
  problems: Problem[];
  notes: Problem[];
}
type ShownField = Pick<ImportField, "key" | "label" | "type">;

const DOES: Record<Does, string> = { add: "Ready", keep: "Here already", change: "Changed", none: "Nothing on it" };
const WIDE = new Set(["name", "nameAr", "party", "account", "item", "itemName", "description", "email", "personEmail", "street", "iban", "serials"]);
const MIDDLE = new Set(["taxNumber", "registrationNo", "phone", "personPhone", "person", "region", "number", "category", "sku"]);

/** Every row as it will be saved. A cell is saved when you leave it; then all rows are checked again. */
export function RowsTable({ id, fields, rows, accounts }: { id: number; fields: ShownField[]; rows: ShownRow[]; accounts: { id: number; name: string }[] }) {
  const [pending, save] = useSave();
  const put = (row: ShownRow, field: string, value: string) => {
    if (value.trim() !== (row.values[field] ?? "")) save(() => saveCell(id, row.id, field, value));
  };
  const label = (key: string) => fields.find((f) => f.key === key)?.label;
  return (
    <div className="overflow-x-auto" aria-busy={pending}>
      <Table className={`${DENSE} w-max min-w-full`}>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">Row</TableHead>
            <TableHead>What happens</TableHead>
            {fields.map((f) => (
              <TableHead key={f.key} className={f.type === "amount" ? "text-end" : ""}>
                {f.label}
              </TableHead>
            ))}
            <TableHead className="w-10" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            const off = r.state === "skip";
            const wrong = new Set(r.problems.map((p) => p.field));
            return (
              <TableRow key={r.id} className={off ? "opacity-55" : r.state === "bad" ? "bg-danger-subtle/40" : ""}>
                <TableCell className="text-xs text-muted-foreground tabular-nums">{r.no}</TableCell>
                <TableCell className="w-64 max-w-64 text-xs max-sm:w-44 max-sm:max-w-44 whitespace-normal">
                  {off ? (
                    "Skipped"
                  ) : (
                    <>
                      {!r.problems.length && !(r.does === "none" && r.notes.length > 0) && <span className={r.does === "add" ? "text-success-fg" : "text-muted-foreground"}>{DOES[r.does]}</span>}
                      {[...r.problems.map((p) => ({ ...p, bad: true })), ...r.notes.map((p) => ({ ...p, bad: false }))].map((p, i) => (
                        <div key={i} className={p.bad ? "text-danger-fg" : "text-warning-fg"}>
                          {p.text}
                          {p.use !== undefined && (
                            <Button variant="link" size="xs" className="h-auto px-1 py-0" disabled={pending} aria-label={`${p.use ? `Use ${p.use} for` : "Empty"} ${label(p.field) ?? p.field}`} onClick={() => put(r, p.field, p.use!)}>
                              {p.use ? `Use ${p.use}` : "Empty it"}
                            </Button>
                          )}
                        </div>
                      ))}
                    </>
                  )}
                </TableCell>
                {fields.map((f) => (
                  <TableCell key={f.key} className="!py-0.5">
                    {f.type === "account" ? (
                      r.does === "none" ? null : (
                        <SearchSelect size="sm" className="w-64" aria-label={`${f.label}, row ${r.no}`} aria-invalid={wrong.has(f.key)} disabled={off} value={r.values[f.key] ?? ""} onChange={(e) => put(r, f.key, e.target.value)}>
                          <NativeSelectOption value="">Choose…</NativeSelectOption>
                          {accounts.map((a) => (
                            <NativeSelectOption key={a.id} value={a.id}>
                              {a.name}
                            </NativeSelectOption>
                          ))}
                        </SearchSelect>
                      )
                    ) : (
                      <input
                        key={r.values[f.key] ?? ""}
                        defaultValue={r.values[f.key] ?? ""}
                        disabled={off}
                        dir="auto"
                        aria-label={`${f.label}, row ${r.no}`}
                        aria-invalid={wrong.has(f.key) || undefined}
                        title={r.values[f.key]}
                        onBlur={(e) => put(r, f.key, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur();
                          if (e.key === "Escape") e.currentTarget.value = r.values[f.key] ?? "";
                        }}
                        className={`h-7 rounded border border-transparent bg-transparent px-1.5 text-sm outline-none hover:border-input focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/40 aria-invalid:border-destructive ${WIDE.has(f.key) ? "w-52" : MIDDLE.has(f.key) ? "w-40" : "w-28"} ${f.type === "amount" ? "text-end tabular-nums" : ""}`}
                      />
                    )}
                  </TableCell>
                ))}
                <TableCell>
                  {(off || r.does !== "none") && (
                    <Button variant="ghost" size="icon-xs" disabled={pending} aria-label={off ? `Take in row ${r.no}` : `Skip row ${r.no}`} title={off ? "Take it in" : "Skip it"} onClick={() => save(() => skipRows(id, [r.id], !off))}>
                      {off ? <RotateCcw /> : <Ban />}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
