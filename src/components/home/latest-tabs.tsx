"use client";

import Link from "next/link";
import { useState } from "react";
import { DENSE, FilterTabs } from "@/components/app/page";
import { StatusPill, type Tone } from "@/components/app/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export interface LatestRow {
  id: number;
  number: string;
  name: string;
  date: string;
  state?: { label: string; tone: Tone };
  /** Printed amount; missing when this person may not see prices. */
  amount?: string;
  href: string;
}

export interface LatestList {
  key: string;
  label: string;
  /** The whole list. */
  all: string;
  rows: LatestRow[];
}

/** The newest documents, one kind at a time: invoices, quotes, payments in. Only the kinds this person may see. */
export function LatestTabs({ lists }: { lists: LatestList[] }) {
  const [tab, setTab] = useState(lists[0]?.key ?? "");
  const list = lists.find((l) => l.key === tab) ?? lists[0];
  if (!list) return null;
  const amounts = list.rows.some((r) => r.amount !== undefined);
  return (
    <section className="min-w-0 overflow-hidden rounded-lg border bg-card">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h2 className="text-sm font-semibold text-heading">Latest</h2>
          {lists.length > 1 && <FilterTabs value={tab} onChange={setTab} label="Kind of document" options={lists.map((l) => ({ key: l.key, label: l.label }))} />}
        </div>
        <Link href={list.all} className="text-xs font-medium text-primary hover:underline">
          All {list.label.toLowerCase()}
        </Link>
      </div>
      {list.rows.length ? (
        <Table className={`border-t ${DENSE}`}>
          <TableHeader className="max-sm:hidden">
            <TableRow>
              <TableHead>Number</TableHead>
              <TableHead>Name</TableHead>
              <TableHead className="max-md:hidden">Date</TableHead>
              <TableHead>State</TableHead>
              {amounts && <TableHead className="text-end">Amount</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <Link href={r.href} className="font-medium whitespace-nowrap text-heading hover:underline">
                    {r.number}
                  </Link>
                </TableCell>
                <TableCell className="max-w-56 truncate">{r.name}</TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground max-md:hidden">{r.date}</TableCell>
                <TableCell>{r.state && <StatusPill tone={r.state.tone}>{r.state.label}</StatusPill>}</TableCell>
                {amounts && <TableCell className="text-end whitespace-nowrap tabular-nums">{r.amount}</TableCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="border-t px-3 py-4 text-sm text-muted-foreground">Nothing yet.</p>
      )}
    </section>
  );
}
