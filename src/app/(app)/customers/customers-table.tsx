"use client";

import { AlertTriangle, Building2, Copy, ExternalLink, FilePlus2, Mail, Phone, Repeat, ScrollText, Sparkles, Star, UserRound, UsersRound, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { OwnerContextItems, OwnersDropdown, useCustomerOwners, type Person } from "@/components/customer-owners";
import { SelectionContext, type Selection } from "@/components/data-table";
import { ExportActions } from "@/components/list-actions";
import { Empty } from "@/components/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AvatarStack } from "@/components/user-avatar";
import type { CustomerRow } from "@/lib/accounts-data";
import { dayLabel } from "@/lib/dates";
import { longDay } from "@/lib/quotation";
import { useMoney, useWords, TaxId } from "@/components/app/company-context";

export type Flag = "top" | "new" | "repeat" | "noTrn" | "noContact";

const FLAGS: Record<Flag, { label: string; icon: typeof Star; cls: string; title: string }> = {
  top: { label: "Top", icon: Star, cls: "bg-warning-subtle text-warning-fg", title: "One of the three biggest customers by what you invoiced" },
  new: { label: "New", icon: Sparkles, cls: "bg-info-subtle text-info-fg", title: "Became a customer in the last 30 days" },
  repeat: { label: "Repeat", icon: Repeat, cls: "bg-success-subtle text-success-fg", title: "Bought more than once" },
  noTrn: { label: "No tax number", icon: AlertTriangle, cls: "bg-pending-subtle text-pending-fg", title: "Save their tax number before the tax invoice" },
  noContact: { label: "No contact", icon: UserRound, cls: "bg-neutral-subtle text-neutral-fg", title: "Nobody saved at this company yet" },
};

/** Small label badges on a customer, always an icon and a word. */
function Flags({ flags }: { flags: Flag[] }) {
  return flags.map((f) => {
    const { label, icon: Icon, cls, title } = FLAGS[f];
    return (
      <Badge key={f} variant="secondary" className={`h-4.5 px-1.5 text-[10px] ${cls}`} title={title}>
        <Icon className="size-3!" /> {label}
      </Badge>
    );
  });
}

export type CustomerListRow = CustomerRow & { flags: Flag[] };

interface Props {
  rows: CustomerListRow[];
  users: Person[];
  /** Admins and "All data" users change owners. */
  canEdit: boolean;
  crm: boolean;
  /** May they make quotes, and see what was bought and is owed. */
  quotes: boolean;
  prices: boolean;
  today: string;
  empty: string;
  /** Tick boxes and their actions (for people who may export). */
  selectable?: boolean;
  /** The list's address with `contact=__ID__`: a click on a row's empty space opens that customer's sheet beside the list. */
  sheetHref?: string;
  /** Sortable column headings. */
  heads?: { name: ReactNode; sales: ReactNode; owed: ReactNode; paid: ReactNode };
  pager?: ReactNode;
}

/**
 * Customers as a dense list. Right-click a row (or long-press on a phone) for its actions and owners; owners can also be
 * changed from the avatars.
 */
export function CustomersTable({ rows, users, canEdit, crm, quotes, prices, today, empty, selectable = false, heads, pager, sheetHref }: Props) {
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const rowIds = rows.map((r) => r.id);
  const ids = rowIds.filter((id) => picked.has(id));
  const selection: Selection = { ids, allMatching: false, count: ids.length, clear: () => setPicked(new Set()) };
  const pageAll = rows.length > 0 && ids.length === rows.length;
  const tick = (id: number) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const bar = (
    <div className="sticky bottom-(--mobile-nav-h) z-20 -mx-1 mt-auto flex min-h-12 flex-wrap items-center gap-2 border-t bg-background/95 py-2 pr-1 pl-1 backdrop-blur md:pr-20">
      {ids.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium">
            {ids.length} customer{ids.length === 1 ? "" : "s"} selected
          </span>
          <ExportActions list="customers" />
          <Button variant="ghost" size="icon-sm" aria-label="Clear selection" onClick={selection.clear}>
            <X />
          </Button>
        </div>
      )}
      <div className="ml-auto">{pager}</div>
    </div>
  );
  if (!rows.length) {
    return (
      <>
        <div className="rounded-lg border bg-card">
          <Empty>{empty}</Empty>
        </div>
        {bar}
      </>
    );
  }
  return (
    <SelectionContext.Provider value={selection}>
      <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
        <Table>
          <TableHeader>
            <TableRow className="text-xs">
              {selectable && (
                <TableHead className="w-9">
                  <Checkbox aria-label="Select all on this page" checked={pageAll} indeterminate={ids.length > 0 && !pageAll} onCheckedChange={(on) => setPicked(on ? new Set(rowIds) : new Set())} />
                </TableHead>
              )}
              <TableHead>{heads?.name ?? "Customer"}</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Owners</TableHead>
              <TableHead>In progress</TableHead>
              {prices && (
                <>
                  <TableHead className="text-right">{heads?.sales ?? "Sales"}</TableHead>
                  <TableHead className="text-right">{heads?.owed ?? "Owes"}</TableHead>
                  <TableHead className="hidden xl:table-cell">{heads?.paid ?? "Last paid"}</TableHead>
                </>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((c) => (
              <CustomerTableRow key={c.id} c={c} users={users} canEdit={canEdit} crm={crm} quotes={quotes} prices={prices} today={today} picked={selectable ? picked.has(c.id) : undefined} onTick={() => tick(c.id)} sheetHref={sheetHref?.replace("__ID__", String(c.id))} />
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2 md:hidden">
        {rows.map((c) => (
          <CustomerCard key={c.id} c={c} users={users} canEdit={canEdit} crm={crm} quotes={quotes} prices={prices} today={today} />
        ))}
      </ul>
      {bar}
    </SelectionContext.Provider>
  );
}

type RowProps = { c: CustomerListRow; users: Person[]; canEdit: boolean; crm: boolean; quotes: boolean; prices: boolean; today: string; /** Undefined: no tick box. */ picked?: boolean; onTick?: () => void; sheetHref?: string };

/** "Yesterday" or "Mon 19 Oct" for the last week, else the full date. */
function when(day: string, today: string) {
  return Math.abs(Date.parse(day) - Date.parse(today)) < 7 * 86400_000 ? dayLabel(day, today) : longDay(day);
}

function details(c: CustomerRow, taxId: string) {
  return [c.industry, c.region, c.trn ? `${taxId} ${c.trn}` : ""].filter(Boolean).join(" · ") || "No details yet";
}

function CustomerTableRow({ c, users, canEdit, crm, quotes, prices, today, picked, onTick, sheetHref }: RowProps) {
  const w = useWords();
  const router = useRouter();
  /** The row's empty space opens the sheet; links, buttons and tick boxes keep their own job. */
  const open = (e: React.MouseEvent) => {
    if (!sheetHref || (e.target as HTMLElement).closest("a, button, input, label, [role=checkbox], [role=menuitem]")) return;
    if (window.getSelection()?.toString()) return;
    router.push(sheetHref, { scroll: false });
  };
  const { money, short: aedShort } = useMoney();
  const state = useCustomerOwners(c.id, c.owners, users);
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<TableRow data-state={picked ? "selected" : undefined} onClick={open} />} className={`select-auto data-popup-open:bg-muted/60 ${sheetHref ? "cursor-pointer" : ""}`}>
        {picked !== undefined && (
          <TableCell className="w-9 py-1.5">
            <Checkbox aria-label={`Select ${c.name}`} checked={picked} onCheckedChange={onTick} />
          </TableCell>
        )}
        <TableCell className="max-w-80 py-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <Link href={`/customers/${c.id}`} className="truncate font-medium hover:underline">
              {c.name}
            </Link>
            <Flags flags={c.flags} />
          </div>
          <div className="truncate text-xs text-muted-foreground">{details(c, w.taxId)}</div>
        </TableCell>
        <TableCell className="max-w-56 py-1.5">
          {c.contact ? (
            <>
              <div className="truncate text-sm" title={c.contact.jobTitle || undefined}>
                {c.contact.name}
                {c.contacts > 1 && <span className="text-xs text-muted-foreground"> +{c.contacts - 1}</span>}
              </div>
              <div className="truncate text-xs text-muted-foreground">{c.contact.phone || c.contact.email || c.contact.jobTitle || "-"}</div>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">-</span>
          )}
        </TableCell>
        <TableCell className="py-1.5">
          <OwnersDropdown users={users} state={state} canEdit={canEdit} />
        </TableCell>
        <TableCell className="py-1.5 text-xs">
          <Progress c={c} prices={prices} />
        </TableCell>
        {prices && (<>
        <TableCell className="py-1.5 text-right">
          {c.invoices ? (
            <>
              <div className="tabular-nums">{aedShort(c.sales)}</div>
              <div className="text-xs text-muted-foreground">
                {c.invoices} invoice{c.invoices === 1 ? "" : "s"}
                {c.lastInvoice && ` · ${when(c.lastInvoice, today)}`}
              </div>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">No sales yet</span>
          )}
        </TableCell>
        <TableCell className="py-1.5 text-right">
          <div className="font-medium tabular-nums">{c.owed ? money(c.owed) : "-"}</div>
          {c.overdue > 0 && <div className="text-xs font-medium text-danger-fg tabular-nums">{money(c.overdue)} overdue</div>}
          {c.advance > 0 && <div className="text-xs text-muted-foreground tabular-nums">{money(c.advance)} in advance</div>}
        </TableCell>
        <TableCell className="hidden py-1.5 text-xs xl:table-cell">{c.lastPaid ? when(c.lastPaid, today) : "-"}</TableCell>
        </>)}
      </ContextMenuTrigger>
      <RowMenu c={c} users={users} canEdit={canEdit} crm={crm} quotes={quotes} prices={prices} state={state} />
    </ContextMenu>
  );
}

/** What is going on right now: open deals, quotes waiting for an answer, orders to deliver. */
function Progress({ c, prices }: { c: CustomerRow; prices: boolean }) {
  const { short: aedShort } = useMoney();
  const bits = [
    c.openDeals ? `${c.openDeals} open deal${c.openDeals === 1 ? "" : "s"}` : "",
    c.openQuotes ? `${c.openQuotes} quote${c.openQuotes === 1 ? "" : "s"} waiting${prices ? ` · ${aedShort(c.openQuotesValue)}` : ""}` : "",
    c.toDeliver ? `${c.toDeliver} to deliver` : "",
  ].filter(Boolean);
  if (!bits.length) return <span className="text-muted-foreground">-</span>;
  return (
    <div className="grid gap-0.5">
      {bits.map((b) => (
        <span key={b} className="truncate">
          {b}
        </span>
      ))}
    </div>
  );
}

function copy(text: string, what: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Could not copy"),
  );
}

function RowMenu({ c, users, canEdit, crm, quotes, prices, state }: Omit<RowProps, "today"> & { state: ReturnType<typeof useCustomerOwners> }) {
  const w = useWords();
  const router = useRouter();
  return (
    <ContextMenuContent className="w-56">
      <ContextMenuGroup>
        <ContextMenuLabel className="truncate">{c.name}</ContextMenuLabel>
        <ContextMenuItem onClick={() => router.push(`/customers/${c.id}`)}>
          <Building2 /> Open customer
        </ContextMenuItem>
      </ContextMenuGroup>
      {quotes && (
        <ContextMenuItem onClick={() => router.push(`/quotes/new?company=${c.id}`)}>
          <FilePlus2 /> New quote
        </ContextMenuItem>
      )}
      {prices && (
        <ContextMenuItem onClick={() => router.push(`/customers/${c.id}?tab=statement`)}>
          <ScrollText /> Statement
        </ContextMenuItem>
      )}
      {crm && (
        <ContextMenuItem onClick={() => router.push(`/contacts/${c.id}`)}>
          <ExternalLink /> People, deals and notes
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <UsersRound /> Owners
          {state.owners.length > 0 && <AvatarStack users={state.owners} size={16} max={3} className="ml-auto" />}
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="w-56">
          <ContextMenuGroup>
            {canEdit ? (
              <>
                <ContextMenuLabel>The first is the main owner</ContextMenuLabel>
                <OwnerContextItems users={users} state={state} />
              </>
            ) : (
              <ContextMenuLabel className="whitespace-normal">
                {state.owners.length ? state.owners.map((o) => o.name).join(", ") : "No owner yet"}. Only someone who sees all customers changes owners.
              </ContextMenuLabel>
            )}
          </ContextMenuGroup>
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuSeparator />
      <ContextMenuItem onClick={() => copy(c.name, "Name")}>
        <Copy /> Copy name
      </ContextMenuItem>
      {c.trn && (
        <ContextMenuItem onClick={() => copy(c.trn, w.taxId)}>
          <Copy /> Copy <TaxId />
        </ContextMenuItem>
      )}
      {c.contact?.phone && (
        <ContextMenuItem onClick={() => copy(c.contact!.phone, "Phone")}>
          <Phone /> Copy phone
        </ContextMenuItem>
      )}
      {c.contact?.email && (
        <ContextMenuItem onClick={() => copy(c.contact!.email, "Email")}>
          <Mail /> Copy email
        </ContextMenuItem>
      )}
    </ContextMenuContent>
  );
}

/** Phone layout: one card per customer; long-press opens the same menu. */
function CustomerCard({ c, users, canEdit, crm, quotes, prices }: RowProps) {
  const w = useWords();
  const { money, short: aedShort } = useMoney();
  const state = useCustomerOwners(c.id, c.owners, users);
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<li />} className="select-auto rounded-lg border bg-card p-2.5">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <Link href={`/customers/${c.id}`} className="block truncate text-sm font-medium">
              {c.name}
            </Link>
            <div className="truncate text-xs text-muted-foreground">{details(c, w.taxId)}</div>
          </div>
          <OwnersDropdown users={users} state={state} canEdit={canEdit} size={22} />
        </div>
        {c.flags.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            <Flags flags={c.flags} />
          </div>
        )}
        <div className="mt-1.5 flex items-end gap-2 text-xs">
          <div className="min-w-0 flex-1 text-muted-foreground">
            <Progress c={c} prices={prices} />
          </div>
          {prices && <div className="text-right">
            {c.owed || c.invoices ? (
              <>
                <div className="text-sm font-medium tabular-nums">{c.owed ? money(c.owed) : aedShort(c.sales)}</div>
                <div className={c.overdue ? "font-medium text-danger-fg" : "text-muted-foreground"}>
                  {c.overdue ? `${money(c.overdue)} overdue` : c.owed ? "owes us" : `${c.invoices} invoice${c.invoices === 1 ? "" : "s"}`}
                </div>
              </>
            ) : (
              <span className="text-muted-foreground">No sales yet</span>
            )}
          </div>}
        </div>
      </ContextMenuTrigger>
      <RowMenu c={c} users={users} canEdit={canEdit} crm={crm} quotes={quotes} prices={prices} state={state} />
    </ContextMenu>
  );
}
