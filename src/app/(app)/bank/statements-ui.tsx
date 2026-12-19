"use client";

import { Check, FileUp, Link2, Plus, RotateCcw, Search, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { BankOption } from "@/components/account-picker";
import { useMoney } from "@/components/app/company-context";
import { FilterTabs } from "@/components/app/page";
import { useSave } from "@/components/app/use-save";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { fromBankQuery } from "@/lib/from-bank";
import { fromMilli, toMilli } from "@/lib/money";
import { longDay } from "@/lib/quotation";
import type { BookRow, Preview, SheetLine } from "@/lib/statement-data";
import { STATEMENT_FIELDS, type StatementColumns } from "@/lib/statement-read";
import { UserError } from "@/lib/user-error";
import { NewMoveDialog, type MoveStart } from "./bank-ui";
import { findEntries, finishStatement, matchLine, matchNew, matchSure, removeStatement, reopenStatement, setWaiting, unmatchLine } from "./statement-actions";

/* ---------- bringing a statement in ---------- */

const num = (s: string) => {
  const n = Number(s.replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
};

type Read = Omit<Preview, "lines"> & { lines: Preview["lines"]; count: number; from?: string; to?: string };
interface Ask {
  sheet?: string;
  columns?: StatementColumns;
  opening?: number;
  save?: boolean;
}

/** Choose the file the bank gave, see that it was read right, save it. */
export function UploadStatement({ account, name, primary = true }: { account: number; name: string; primary?: boolean }) {
  const router = useRouter();
  const { money } = useMoney();
  const input = useRef<HTMLInputElement>(null);
  const [pending, save] = useSave();
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<string[]>([]);
  const [read, setRead] = useState<Read | null>(null);
  const [opening, setOpening] = useState("");
  const [choose, setChoose] = useState(false);

  const send = (f: File, ask: Ask) =>
    save(
      async () => {
        const form = new FormData();
        form.set("file", f);
        form.set("ask", JSON.stringify({ account, ...ask }));
        const res = await fetch("/api/bank-statement", { method: "POST", body: form });
        const r = (await res.json().catch(() => ({}))) as Partial<Read> & { id?: number; sheets?: string[]; error?: string };
        if (!res.ok) throw new UserError(r.error ?? "The file could not be read. Try again.");
        return r;
      },
      (r) => (r.id ? "Statement saved" : undefined),
      {
        after: (r) => {
          if (r.id) {
            setFile(null);
            router.push(`/bank/${account}/statements/${r.id}`);
            return;
          }
          setFile(f);
          if (r.sheets) return setSheets(r.sheets);
          const got = r as Read;
          setSheets([]);
          setRead(got);
          setOpening(String(got.opening));
          if (got.missing) setChoose(true);
        },
      },
    );
  const again = (x: Ask) => file && read && send(file, { sheet: read.sheet || undefined, columns: read.columns, ...(read.fromFile ? {} : { opening: num(opening) }), ...x });
  const column = (key: keyof StatementColumns, v: string) => {
    const columns = { ...read!.columns };
    if (v === "") delete columns[key];
    else columns[key] = Number(v);
    again({ columns });
  };
  const ready = !!read && !read.missing && !read.stop && read.count > 0;

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".xlsx,.csv,.txt,text/csv"
        className="sr-only"
        tabIndex={-1}
        aria-label="Bank statement file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setRead(null);
          setChoose(false);
          send(f, {});
        }}
      />
      <Button size="sm" variant={primary ? "default" : "outline"} pending={pending && !file} onClick={() => input.current?.click()}>
        <FileUp /> Add a statement
      </Button>
      <Dialog
        open={!!file}
        onOpenChange={(o) => {
          if (!o) {
            setFile(null);
            setRead(null);
            setSheets([]);
          }
        }}
      >
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{sheets.length ? "Which sheet?" : `Statement of ${name}`}</DialogTitle>
            <DialogDescription className="break-all">{file?.name}</DialogDescription>
          </DialogHeader>
          {sheets.length > 0 && (
            <div className="grid gap-1.5">
              {sheets.map((s) => (
                <Button key={s} variant="outline" className="justify-start" pending={pending} onClick={() => file && send(file, { sheet: s })}>
                  {s}
                </Button>
              ))}
            </div>
          )}
          {read && !sheets.length && (
            <>
              {!read.missing && read.count > 0 && (
                <div className="grid gap-2">
                  <p className="text-sm">
                    <span className="font-medium">
                      {read.count} {read.count === 1 ? "line" : "lines"}
                    </span>
                    , {longDay(read.from!)} to {longDay(read.to!)}. Starts at {money(read.opening)}, ends at <span className="font-medium">{money(read.closing)}</span>.{read.known > 0 && ` ${read.known} already on an earlier statement, left out.`}
                  </p>
                  <div className="overflow-hidden rounded-lg border text-xs">
                    {read.lines.map((l, i) => (
                      <div key={i} className="flex items-center gap-3 border-b px-2.5 py-1.5 last:border-b-0">
                        <span className="shrink-0 whitespace-nowrap text-muted-foreground">{longDay(l.date)}</span>
                        <span className="min-w-0 flex-1 truncate" title={l.description}>
                          {l.description || l.reference || "no description"}
                        </span>
                        <span className={`shrink-0 whitespace-nowrap tabular-nums ${l.amount > 0 ? "text-success-fg" : ""}`}>
                          {l.amount > 0 ? "in" : "out"} {money(Math.abs(l.amount))}
                        </span>
                      </div>
                    ))}
                    {read.count > read.lines.length && <p className="px-2.5 py-1.5 text-muted-foreground">and {read.count - read.lines.length} more</p>}
                  </div>
                </div>
              )}
              {!read.missing && !read.fromFile && read.count > 0 && (
                <div className="grid gap-1.5">
                  <Label htmlFor="st-open">Balance before the first line</Label>
                  <Input id="st-open" inputMode="decimal" className="w-48" value={opening} onChange={(e) => setOpening(e.target.value)} onBlur={() => num(opening) !== read.opening && again({})} />
                  <p className="text-xs text-muted-foreground">The file does not show balances. Take it from the statement on your bank&apos;s website.</p>
                </div>
              )}
              {(read.missing || read.stop) && <p className="rounded-lg border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger-fg">{read.missing ?? read.stop}</p>}
              {read.problems.length > 0 && (
                <ul className="grid gap-0.5 text-xs text-muted-foreground">
                  {read.problems.slice(0, 5).map((x) => (
                    <li key={x.no}>
                      Row {x.no}: {x.text}
                    </li>
                  ))}
                </ul>
              )}
              {read.note && !read.stop && <p className="rounded-lg border border-warning/40 bg-warning-subtle px-3 py-2 text-sm text-warning-fg">{read.note}</p>}
              {choose ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {STATEMENT_FIELDS.map((f) => (
                    <div key={f.key} className="grid gap-1">
                      <Label htmlFor={`st-${f.key}`} title={f.hint} className="text-xs">
                        {f.label}
                      </Label>
                      <NativeSelect id={`st-${f.key}`} className="w-full" disabled={pending} value={String(read.columns[f.key as keyof StatementColumns] ?? "")} onChange={(e) => column(f.key as keyof StatementColumns, e.target.value)}>
                        <NativeSelectOption value="">Not in the file</NativeSelectOption>
                        {read.headers.map((h, i) => (
                          <NativeSelectOption key={i} value={String(i)}>
                            {h || `Column ${i + 1}`}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </div>
                  ))}
                </div>
              ) : (
                <button type="button" className="w-fit text-xs font-medium text-primary hover:underline" onClick={() => setChoose(true)}>
                  Something read wrong? Choose the columns
                </button>
              )}
              <DialogFooter>
                <Button pending={pending} disabled={!ready} onClick={() => again({ save: true })}>
                  <Check /> Save and match
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ---------- working through it ---------- */

const WHY = { reference: "Same number", name: "Same name", amount: "Same amount" } as const;
const title = (r: BookRow) => r.who ?? r.memo;
type Tab = "todo" | "done" | "all" | "books";
const STEP = 200;

function Entry({ r, quiet = false }: { r: BookRow; quiet?: boolean }) {
  return (
    <span className="min-w-0">
      <Link href={`/journals/${r.entryId}`} className={`block truncate text-sm hover:underline ${quiet ? "" : "font-medium"}`} title={r.memo}>
        {title(r)}
      </Link>
      <span className="block truncate text-xs text-muted-foreground" title={r.memo}>
        {longDay(r.date)} · {r.who ? r.memo : r.number}
      </span>
    </span>
  );
}

/** The entries from just before the first statement: one the bank did not have yet explains why the two start apart. */
export function Earlier({ statement, rows }: { statement: number; rows: BookRow[] }) {
  const { money } = useMoney();
  const [pending, save] = useSave();
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  if (!open)
    return (
      <button type="button" className="mt-1 block font-medium underline underline-offset-2" onClick={() => setOpen(true)}>
        Was something from before that day still on its way to the bank?
      </button>
    );
  return (
    <span className="mt-2 block max-h-56 overflow-y-auto rounded-md border bg-card text-foreground">
      {rows.map((r) => (
        <span key={r.id} className="flex items-center gap-3 border-b px-2.5 py-1.5 last:border-b-0">
          <span className="min-w-0 flex-1">
            <Entry r={r} quiet />
          </span>
          <span className="shrink-0 whitespace-nowrap tabular-nums">{money(r.amount)}</span>
          <Button size="xs" variant="outline" pending={pending} onClick={() => save(() => setWaiting(statement, r.id, true))}>
            On its way
          </Button>
        </span>
      ))}
    </span>
  );
}

/** The lines of the bank with what each one is in our books: matched, suggested, or still to find or to enter. */
export function Worksheet({ statement, lines, outstanding, waiting, accounts, account, may }: { /** Said to have been on their way when the first statement starts. */ waiting: number[]; statement: { id: number; open: boolean; toOn: string }; lines: SheetLine[]; outstanding: BookRow[]; accounts: BankOption[]; account: number; may: { work: boolean; receipts: boolean; payouts: boolean; expenses: boolean } }) {
  const { money } = useMoney();
  const left = lines.filter((l) => !l.matched.length);
  const sure = left.filter((l) => l.suggestion?.sure).length;
  const [picked, setPicked] = useState<Tab | null>(null);
  const tab = picked ?? (left.length ? "todo" : "all");
  const [limit, setLimit] = useState(STEP);
  const [finding, setFinding] = useState<SheetLine | null>(null);
  const [making, setMaking] = useState<{ line: SheetLine; what: MoveStart["what"] } | null>(null);
  const [pending, save] = useSave();
  const work = statement.open && may.work;
  const shown = tab === "todo" ? left : tab === "done" ? lines.filter((l) => l.matched.length) : lines;
  const back = `/bank/${account}/statements/${statement.id}`;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <FilterTabs
          label="Lines"
          value={tab}
          onChange={(t) => {
            setPicked(t);
            setLimit(STEP);
          }}
          options={[
            { key: "todo", label: "To match", count: left.length, alert: true },
            { key: "done", label: "Matched", count: lines.length - left.length },
            { key: "all", label: "All", count: lines.length },
            { key: "books", label: "Only in our books", count: outstanding.length },
          ]}
        />
        {work && sure > 0 && (
          <Button size="sm" variant="outline" className="ms-auto" pending={pending} onClick={() => save(() => matchSure(statement.id), (r) => `${r.n} ${r.n === 1 ? "line" : "lines"} matched`)}>
            <Check /> Match the {sure === 1 ? "sure one" : `${sure} sure ones`}
          </Button>
        )}
      </div>

      {tab === "books" ? (
        <div className="overflow-hidden rounded-lg border bg-card">
          <p className="border-b px-3 py-2 text-xs text-muted-foreground">In the books by {longDay(statement.toOn)}, and not on a statement yet: on its way to the bank. It waits here for the next statement. If it never happened, cancel or void it.</p>
          {outstanding.map((r) => (
            <div key={r.id} className="flex items-center gap-3 border-b px-3 py-1.5 last:border-b-0">
              <div className="min-w-0 flex-1">
                <Entry r={r} />
              </div>
              <span className={`shrink-0 text-sm whitespace-nowrap tabular-nums ${r.amount > 0 ? "text-success-fg" : ""}`}>{money(r.amount)}</span>
              {work && waiting.includes(r.id) && (
                <Button variant="ghost" size="icon-xs" aria-label="It was at the bank" title="It was at the bank after all" pending={pending} onClick={() => save(() => setWaiting(statement.id, r.id, false))}>
                  <X />
                </Button>
              )}
            </div>
          ))}
          {!outstanding.length && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Everything in the books is on a statement.</p>}
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          <div className="hidden grid-cols-[6.5rem_minmax(0,1fr)_9rem_minmax(0,1.1fr)] gap-x-3 border-b px-3 py-1.5 text-xs font-medium text-muted-foreground md:grid">
            <span>Date</span>
            <span>At the bank</span>
            <span className="text-end">Amount</span>
            <span>In our books</span>
          </div>
          {shown.slice(0, limit).map((l) => (
            <div key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b px-3 py-1.5 last:border-b-0 md:grid-cols-[6.5rem_minmax(0,1fr)_9rem_minmax(0,1.1fr)]">
              <span className="text-xs whitespace-nowrap text-muted-foreground max-md:order-1 max-md:col-span-2">{longDay(l.date)}</span>
              <span className="min-w-0 max-md:order-2">
                <span className="line-clamp-2 text-sm break-words" title={l.description}>
                  {l.description || l.reference || "no description"}
                </span>
                {l.description && l.reference && <span className="block truncate text-xs text-muted-foreground">{l.reference}</span>}
              </span>
              <span className={`text-end text-sm font-medium whitespace-nowrap tabular-nums max-md:order-3 ${l.amount > 0 ? "text-success-fg" : ""}`}>{money(l.amount)}</span>
              <div className="flex min-w-0 items-center gap-2 max-md:order-4 max-md:col-span-2 max-md:rounded-md max-md:bg-surface-sunken max-md:px-2 max-md:py-1.5">
                {l.matched.length ? (
                  <>
                    <Check className="size-4 shrink-0 text-success-fg" aria-label="Matched" />
                    <div className="min-w-0 flex-1">{l.matched.length === 1 ? <Entry r={l.matched[0]} quiet /> : <span className="block truncate text-sm" title={l.matched.map(title).join(", ")}>{`${l.matched.length} entries: ${l.matched.map(title).join(", ")}`}</span>}</div>
                    {work && (
                      <Button variant="ghost" size="icon-xs" aria-label="Take the match off" title="Not this one" pending={pending} onClick={() => save(() => unmatchLine(l.id))}>
                        <X />
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    {l.suggestion ? (
                      <>
                        <div className="min-w-0 flex-1">
                          <Entry r={l.suggestion.row} />
                        </div>
                        <Badge variant="outline" className="shrink-0 max-lg:hidden">
                          {WHY[l.suggestion.why]}
                        </Badge>
                        {work && (
                          <Button size="xs" pending={pending} onClick={() => save(() => matchLine(l.id, [l.suggestion!.bookId]))}>
                            <Link2 /> Match
                          </Button>
                        )}
                      </>
                    ) : (
                      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">Not in the books</span>
                    )}
                    {work && (
                      <>
                        <Button variant="outline" size={l.suggestion ? "icon-xs" : "xs"} aria-label="Find it in the books" title="Find it in the books" onClick={() => setFinding(l)}>
                          <Search /> {!l.suggestion && "Find"}
                        </Button>
                        <AddEntry line={l} back={back} account={account} may={may} many={accounts.length > 1} small={!!l.suggestion} onMove={(what) => setMaking({ line: l, what })} />
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
          {!shown.length && <p className="px-3 py-6 text-center text-sm text-muted-foreground">{tab === "todo" ? "Every line of the bank is matched." : "Nothing here yet."}</p>}
          {shown.length > limit && (
            <button type="button" className="w-full px-3 py-2 text-sm font-medium text-primary hover:bg-surface-sunken" onClick={() => setLimit(limit + STEP)}>
              Show {Math.min(STEP, shown.length - limit)} more of {shown.length - limit}
            </button>
          )}
        </div>
      )}

      {finding && <FindEntries key={finding.id} line={finding} onClose={() => setFinding(null)} />}
      {making && (
        <NewMoveDialog
          key={`${making.line.id}${making.what}`}
          accounts={accounts}
          here={account}
          charges={may.expenses}
          start={{ what: making.what, on: making.line.date, amount: Math.abs(making.line.amount), in: making.line.amount > 0, reference: (making.line.reference || making.line.description).slice(0, 120) }}
          onClose={() => setMaking(null)}
          onMade={(made) => save(() => matchNew(making.line.id, made), (r) => (r.matched ? "Saved and matched" : "Saved. Its amount differs from the bank's, so it is not matched."))}
        />
      )}
    </div>
  );
}

/** Enters what the bank knows and the books do not, filled in from the line. */
function AddEntry({ line, back, account, may, many, small, onMove }: { line: SheetLine; back: string; account: number; may: { receipts: boolean; payouts: boolean; expenses: boolean }; many: boolean; small: boolean; onMove: (what: MoveStart["what"]) => void }) {
  const into = line.amount > 0;
  const q = fromBankQuery({ on: line.date, amount: Math.abs(line.amount), account, reference: (line.reference || line.description).slice(0, 120), back });
  const go = (href: string, label: string) => (
    <DropdownMenuItem key={href} render={<Link href={`${href}${href.includes("?") ? "&" : "?"}${q}`} />}>
      {label}
    </DropdownMenuItem>
  );
  const move = (what: MoveStart["what"], label: string) => (
    <DropdownMenuItem key={what} onClick={() => onMove(what)}>
      {label}
    </DropdownMenuItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size={small ? "icon-xs" : "xs"} aria-label="Enter it in the books" title="Enter it in the books" />}>
        <Plus /> {!small && "Enter"}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {into && may.receipts && go("/payments-in/new", "Payment from a customer")}
        {!into && may.payouts && go("/payments-out/new", "Payment to a supplier")}
        {!into && may.expenses && go("/expenses?new=1", "Expense")}
        {!into && may.expenses && move("charge", "Bank charge")}
        {into && move("interest", "Interest from the bank")}
        {many && move("transfer", into ? "Transfer from another account" : "Transfer to another account")}
        {move(into ? "owner_in" : "owner_out", into ? "Owner puts money in" : "Owner takes money out")}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One or several entries that add up to a line: a deposit of three cheques, a card settlement less its fee. */
function FindEntries({ line, onClose }: { line: SheetLine; onClose: () => void }) {
  const { money } = useMoney();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<BookRow[] | null>(null);
  const [picked, setPicked] = useState<BookRow[]>([]);
  const [pending, save] = useSave();
  useEffect(() => {
    let live = true;
    const t = setTimeout(
      () =>
        findEntries(line.id, q).then(
          (r) => live && setRows(r),
          () => live && setRows([]),
        ),
      q ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [line.id, q]);
  const sum = fromMilli(picked.reduce((s, r) => s + toMilli(r.amount), 0));
  const rest = fromMilli(toMilli(line.amount) - toMilli(sum));
  const list = [...picked, ...(rows ?? []).filter((r) => !picked.some((p) => p.id === r.id))];
  const toggle = (r: BookRow) => setPicked(picked.some((p) => p.id === r.id) ? picked.filter((p) => p.id !== r.id) : [...picked, r]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{money(line.amount)} in our books</DialogTitle>
          <DialogDescription className="line-clamp-2">
            {longDay(line.date)} · {line.description || line.reference}
          </DialogDescription>
        </DialogHeader>
        <Input aria-label="Search the books" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, number, amount" />
        <div className="max-h-[50svh] overflow-y-auto rounded-lg border">
          {list.map((r) => (
            <label key={r.id} className="flex cursor-pointer items-center gap-2.5 border-b px-3 py-1.5 last:border-b-0 hover:bg-surface-sunken">
              <Checkbox checked={picked.some((p) => p.id === r.id)} onCheckedChange={() => toggle(r)} aria-label={title(r)} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{title(r)}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {longDay(r.date)} · {r.who ? r.memo : r.number}
                </span>
              </span>
              <span className={`shrink-0 text-sm whitespace-nowrap tabular-nums ${toMilli(r.amount) === toMilli(line.amount) ? "font-semibold" : ""}`}>{money(r.amount)}</span>
            </label>
          ))}
          {rows && !list.length && <p className="px-3 py-6 text-center text-sm text-muted-foreground">{q ? "Nothing like that." : "Every entry of this account is on a statement."}</p>}
          {!rows && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Looking…</p>}
        </div>
        <DialogFooter className="items-center">
          <span className="me-auto text-sm text-muted-foreground">{picked.length === 0 ? "Tick one, or several that add up to it." : rest ? `${money(sum)} ticked, ${money(Math.abs(rest))} ${Math.sign(rest) === Math.sign(line.amount) ? "to go" : "too much"}` : "It adds up."}</span>
          <Button pending={pending} disabled={!picked.length || rest !== 0} onClick={() => save(() => matchLine(line.id, picked.map((r) => r.id)), "Matched", { after: onClose })}>
            <Link2 /> Match
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The buttons of the statement itself. */
export function StatementButtons({ id, account, open, ready, why, may, latest }: { id: number; account: number; open: boolean; ready: boolean; why: string; may: { work: boolean; undo: boolean }; latest: boolean }) {
  const router = useRouter();
  const [pending, save] = useSave();
  if (!open)
    return may.undo && latest ? (
      <Button variant="outline" size="sm" pending={pending} onClick={() => confirm("Open this statement again? It is agreed now.") && save(() => reopenStatement(id), "Open again")}>
        <RotateCcw /> Open again
      </Button>
    ) : null;
  if (!may.work) return null;
  return (
    <>
      <AlertDialog>
        <AlertDialogTrigger render={<Button variant="outline" size="sm" />}>
          <Trash2 /> Remove
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this statement?</AlertDialogTitle>
            <AlertDialogDescription>The statement and its matches go. Your books stay as they are, and you can add the file again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={() => save(() => removeStatement(id), "Statement removed", { after: () => router.replace(`/bank/${account}/statements`) })}>
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Button size="sm" pending={pending} disabled={!ready} title={ready ? undefined : why} onClick={() => save(() => finishStatement(id), "The bank and the books agree")}>
        <Check /> Finish
      </Button>
    </>
  );
}
