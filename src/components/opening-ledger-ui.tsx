"use client";

import { FileUp, ListChecks, Save, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { postExisting, postOpeningBalances, previewExistingDocuments, readTrialBalance, setCutover, type TbPreview } from "@/app/(app)/settings/opening-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { ACCOUNT_TYPES, type AccountType } from "@/lib/ledger/coa-templates";
import { sourceLabel } from "@/lib/ledger/journal";
import { fromMilli, sumMinor, toMilli } from "@/lib/money";
import { errorText } from "@/lib/user-error";
import { useMoney } from "@/components/app/company-context";

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = <T,>(fn: () => Promise<T>, ok: string | ((r: T) => string), after?: (r: T) => void) =>
    start(async () => {
      try {
        const r = await fn();
        toast.success(typeof ok === "function" ? ok(r) : ok);
        after?.(r);
        router.refresh();
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return [pending, run] as const;
}

/** The day the ledger starts. Locked once documents or opening balances are posted. */
export function CutoverForm({ value, locked }: { value: string | null; locked: boolean }) {
  const [pending, run] = useRun();
  const [d, setD] = useState(value ?? "");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input type="date" className="w-44" value={d} disabled={locked} onChange={(e) => setD(e.target.value)} aria-label="The day the books start" />
      {!locked && (
        <Button size="sm" pending={pending} disabled={!d || d === value} onClick={() => run(() => setCutover(d), "Saved")}>
          <Save /> Save
        </Button>
      )}
    </div>
  );
}

export interface MapAccount {
  id: number;
  code: string;
  name: string;
  type: AccountType;
}

/**
 * The old system's trial balance in, one opening entry out: read the file, check or change the account each line goes to,
 * compare what customers and suppliers owe with the open invoices and bills here, then post.
 */
export function TrialBalanceImport({ accounts, arId, apId }: { accounts: MapAccount[]; arId: number; apId: number }) {
  const { amount } = useMoney();
  const [pending, run] = useRun();
  const [data, setData] = useState<TbPreview | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const set = (i: number, accountId: number | null) => setData((d) => (d ? { ...d, rows: d.rows.map((r, j) => (j === i ? { ...r, accountId } : r)) } : d));

  if (!data) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Input type="file" accept=".xlsx,.csv" className="max-w-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Trial balance file" />
        <Button
          size="sm"
          pending={pending}
          disabled={!file}
          onClick={() => {
            const f = new FormData();
            f.set("file", file as File);
            run(() => readTrialBalance(f), (r) => `${r.rows.length} lines read`, setData);
          }}
        >
          <FileUp /> Read file
        </Button>
        <span className="text-xs text-muted-foreground">The trial balance of your old system, on the evening before your books start here (Excel or CSV).</span>
      </div>
    );
  }

  const tot = (k: "debit" | "credit") => fromMilli(sumMinor(data.rows.map((r) => toMilli(r[k]))));
  const debit = tot("debit");
  const credit = tot("credit");
  const mappedTo = (id: number) => fromMilli(sumMinor(data.rows.filter((r) => r.accountId === id).map((r) => toMilli(r.debit) - toMilli(r.credit))));
  const hereAr = fromMilli(sumMinor(data.customers.map((c) => toMilli(c.amount))));
  const hereAp = fromMilli(sumMinor(data.suppliers.map((c) => toMilli(c.amount))));
  const oldAr = mappedTo(arId);
  const oldAp = -mappedTo(apId);
  const missing = data.rows.filter((r) => !r.accountId).length;

  return (
    <div className="grid gap-3">
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[44rem] text-sm">
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th className="px-2 py-2 text-start font-medium">Account in your old system</th>
              <th className="w-28 px-2 py-2 text-end font-medium">Debit</th>
              <th className="w-28 px-2 py-2 text-end font-medium">Credit</th>
              <th className="w-[22rem] px-2 py-2 text-start font-medium">Goes to</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r, i) => (
              <tr key={`${r.name}-${i}`} className={`border-b last:border-0 ${r.accountId ? "" : "bg-warning-subtle"}`}>
                <td className="px-2 py-1.5">
                  {r.name}
                  {r.code && <span className="ms-1 font-mono text-xs text-muted-foreground">{r.code}</span>}
                </td>
                <td className="px-2 py-1.5 text-end tabular-nums">{r.debit ? amount(r.debit) : ""}</td>
                <td className="px-2 py-1.5 text-end tabular-nums">{r.credit ? amount(r.credit) : ""}</td>
                <td className="px-2 py-1.5">
                  <NativeSelect size="sm" className="w-full" value={r.accountId ? String(r.accountId) : ""} onChange={(e) => set(i, e.target.value ? Number(e.target.value) : null)} aria-label={`Our account for ${r.name}`}>
                    <NativeSelectOption value="">Pick our account…</NativeSelectOption>
                    {ACCOUNT_TYPES.map((t) => (
                      <NativeSelectOptGroup key={t.key} label={t.plural}>
                        {accounts
                          .filter((a) => a.type === t.key)
                          .map((a) => (
                            <NativeSelectOption key={a.id} value={String(a.id)}>
                              {a.code} · {a.name}
                            </NativeSelectOption>
                          ))}
                      </NativeSelectOptGroup>
                    ))}
                  </NativeSelect>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t bg-muted/40 font-medium">
              <td className="px-2 py-2">Total{debit !== credit && <span className="ms-2 text-destructive">off by {amount(Math.abs(debit - credit))}: the difference goes to Opening balance equity</span>}</td>
              <td className="px-2 py-2 text-end tabular-nums">{amount(debit)}</td>
              <td className="px-2 py-2 text-end tabular-nums">{amount(credit)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {[
          { label: "Customers owe (receivables)", old: oldAr, here: hereAr, n: data.customers.length, who: "customers" },
          { label: "We owe suppliers (payables)", old: oldAp, here: hereAp, n: data.suppliers.length, who: "suppliers" },
        ].map((c) => {
          const diff = fromMilli(toMilli(c.old) - toMilli(c.here));
          return (
            <div key={c.label} className="rounded-lg border p-3 text-sm">
              <div className="font-medium">{c.label}</div>
              <div className="mt-1 grid grid-cols-[1fr_auto] gap-x-4 text-xs tabular-nums">
                <span className="text-muted-foreground">Trial balance</span>
                <span className="text-end">{amount(c.old)}</span>
                <span className="text-muted-foreground">
                  Open papers here ({c.n} {c.who})
                </span>
                <span className="text-end">{amount(c.here)}</span>
                <span className={diff ? "text-warning-fg" : "text-success-fg"}>{diff ? "Not matched (kept on the account without a name)" : "Matches"}</span>
                <span className="text-end">{diff ? amount(diff) : ""}</span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={() => setData(null)}>
          Another file
        </Button>
        {missing > 0 && <span className="text-sm text-warning-fg">{missing} line{missing === 1 ? "" : "s"} still need an account.</span>}
        <span className="ms-auto text-xs text-muted-foreground">Dated the evening before. Reverse it from Journals to do it again.</span>
        <Button
          pending={pending}
          disabled={missing > 0}
          onClick={() =>
            run(
              () => postOpeningBalances({ rows: data.rows.map((r) => ({ name: r.name, code: r.code, debit: r.debit, credit: r.credit, accountId: r.accountId as number })) }),
              (r) => `Opening balances posted as ${r.number}`,
            )
          }
        >
          <Send /> Post opening balances
        </Button>
      </div>
    </div>
  );
}

/** Posts every document since the start of the books that is not booked yet, after showing what that would be. */
export function BackfillCard() {
  const [pending, run] = useRun();
  const [preview, setPreview] = useState<{ posted: number; byType: Record<string, number> } | null>(null);
  const list = (byType: Record<string, number>) =>
    Object.entries(byType)
      .map(([t, n]) => `${n} ${sourceLabel(t).toLowerCase()}${n === 1 ? "" : "s"}`)
      .join(", ");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" size="sm" pending={pending} onClick={() => run(() => previewExistingDocuments(), (r) => (r.posted ? `${r.posted} entries to post` : "Everything is already posted"), setPreview)}>
        <ListChecks /> Check what is missing
      </Button>
      {preview && (
        <>
          <span className="text-sm">{preview.posted ? `Would post ${preview.posted} entries: ${list(preview.byType)}.` : "Every paper since then is booked."}</span>
          {preview.posted > 0 && (
            <Button size="sm" pending={pending} onClick={() => run(() => postExisting(), (r) => `${r.posted} entries posted`, () => setPreview(null))}>
              <Send /> Post them
            </Button>
          )}
        </>
      )}
    </div>
  );
}
