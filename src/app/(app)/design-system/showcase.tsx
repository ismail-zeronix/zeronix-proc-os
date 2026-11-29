"use client";

import { Bell, ChevronDown, Copy, Download, Filter, MoreHorizontal, Pencil, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { contrastRatio } from "@/lib/contrast";

/** Re-renders when the light/dark switch changes the <html> class. */
function useThemeTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const o = new MutationObserver(() => setTick((t) => t + 1));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    return () => o.disconnect();
  }, []);
  return tick;
}

/** The ratio between an element's computed text and background colours, with the AA verdict. */
function Ratio({ target, min = 4.5 }: { target: React.RefObject<HTMLElement | null>; min?: number }) {
  const tick = useThemeTick();
  const [r, setR] = useState<number | null>(null);
  useEffect(() => {
    const el = target.current;
    if (!el) return;
    // wait a frame so a theme switch has repainted before reading
    const id = requestAnimationFrame(() => {
      const cs = getComputedStyle(el);
      let bg = cs.backgroundColor;
      // transparent fills: read the card behind
      if (bg.startsWith("rgba") && bg.endsWith(", 0)")) bg = getComputedStyle(el.parentElement ?? el).backgroundColor;
      setR(contrastRatio(cs.color, bg));
    });
    return () => cancelAnimationFrame(id);
  }, [target, tick]);
  if (r == null) return <span className="text-[11px] text-muted-foreground tabular">…</span>;
  const ok = r >= min;
  return (
    <span className={`text-[11px] font-medium tabular ${ok ? "text-success-fg" : "text-danger-fg"}`}>
      {r.toFixed(2)}:1 {ok ? (min >= 4.5 ? "AA" : "AA non-text") : "fails"}
    </span>
  );
}

export function SurfaceSwatch({ label, bg, fg, note }: { label: string; bg: string; fg: string; note: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div ref={ref} className="flex h-14 items-end justify-between px-3 pb-2 text-sm font-medium" style={{ background: `var(${bg})`, color: `var(${fg})` }}>
        <span>Aa {label}</span>
      </div>
      <div className="grid gap-0.5 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <code className="truncate text-[11px] text-muted-foreground">{bg}</code>
          <Ratio target={ref} />
        </div>
        <span className="truncate text-xs text-muted-foreground">{note}</span>
      </div>
    </div>
  );
}

export function StatusRow({ k, label, use }: { k: string; label: string; use: string }) {
  const text = useRef<HTMLSpanElement>(null);
  const badge = useRef<HTMLSpanElement>(null);
  return (
    <div className="grid grid-cols-[1rem_8rem_1fr] items-center gap-x-3 gap-y-1 border-b py-2 last:border-0 sm:grid-cols-[1rem_9rem_9rem_1fr_auto_auto]">
      <span className="size-3 rounded-full" style={{ background: `var(--${k})` }} />
      <span className="text-sm font-medium text-heading">{label}</span>
      <span className="col-start-2 sm:col-start-auto">
        <Badge ref={badge} variant={k as "success"}>
          {label}
        </Badge>
      </span>
      <span className="col-span-2 text-xs text-muted-foreground sm:col-span-1">{use}</span>
      <span ref={text} className="text-xs font-medium" style={{ color: `var(--${k}-fg)` }}>
        Text on card
      </span>
      <span className="flex gap-3">
        <Ratio target={badge} />
      </span>
    </div>
  );
}

export function ButtonsDemo() {
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button>
          <Plus /> New invoice
        </Button>
        <Button variant="secondary">Save draft</Button>
        <Button variant="outline">
          <Download /> Export
        </Button>
        <Button variant="ghost">Cancel</Button>
        <Button variant="destructive">
          <Trash2 /> Delete
        </Button>
        <Button variant="link">View all</Button>
        <Button className="bg-success-fg text-white hover:bg-success-fg/90">Record payment</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="xs">Extra small</Button>
        <Button size="sm">Small</Button>
        <Button>Default</Button>
        <Button size="lg">Large</Button>
        <Button size="icon-sm" variant="outline" aria-label="Edit">
          <Pencil />
        </Button>
        <Button size="icon" variant="outline" aria-label="Copy">
          <Copy />
        </Button>
        <Button disabled>Disabled</Button>
        <Button
          pending={busy}
          onClick={() => {
            setBusy(true);
            setTimeout(() => setBusy(false), 1500);
          }}
        >
          <Sparkles /> Click: busy state
        </Button>
      </div>
    </div>
  );
}

export function FormsDemo() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div className="grid gap-1.5">
        <Label htmlFor="ds-name">Customer name</Label>
        <Input id="ds-name" placeholder="Al Noor Logistics LLC" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="ds-search">Search</Label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="ds-search" className="pl-8" placeholder="Number, customer, PO" />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="ds-emirate">Emirate</Label>
        <NativeSelect id="ds-emirate" defaultValue="Dubai">
          {["Dubai", "Abu Dhabi", "Sharjah", "Ajman"].map((e) => (
            <NativeSelectOption key={e} value={e}>
              {e}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="ds-trn">TRN</Label>
        <Input id="ds-trn" aria-invalid defaultValue="10039876" />
        <span className="text-xs text-danger-fg">A TRN has 15 digits.</span>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="ds-disabled">Currency</Label>
        <Input id="ds-disabled" disabled defaultValue="AED" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="ds-amount">Amount</Label>
        <Input id="ds-amount" inputMode="decimal" className="text-right tabular" defaultValue="18,601.50" />
      </div>
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor="ds-notes">Notes</Label>
        <Textarea id="ds-notes" placeholder="Delivery to the warehouse gate, ask for Hassan." />
      </div>
      <div className="grid content-start gap-2 pt-6">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox defaultChecked /> Send a copy to the customer
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox /> Mark as decision maker
        </label>
      </div>
    </div>
  );
}

export function NavDemo() {
  return (
    <div className="grid gap-4">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm">
        <a href="#" className="text-muted-foreground hover:text-foreground">
          Accounts
        </a>
        <span className="text-muted-foreground">/</span>
        <a href="#" className="text-muted-foreground hover:text-foreground">
          Invoices
        </a>
        <span className="text-muted-foreground">/</span>
        <span aria-current="page" className="font-medium text-heading">
          INV-00006
        </span>
      </nav>
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="lines">Lines</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          <TabsTrigger value="ledger">Ledger</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="pt-2 text-sm text-muted-foreground">
          Tabs keep secondary content one click away instead of stacking cards.
        </TabsContent>
        <TabsContent value="lines" className="pt-2 text-sm text-muted-foreground">
          3 lines.
        </TabsContent>
        <TabsContent value="payments" className="pt-2 text-sm text-muted-foreground">
          1 payment.
        </TabsContent>
        <TabsContent value="ledger" className="pt-2 text-sm text-muted-foreground">
          2 journal entries.
        </TabsContent>
      </Tabs>
      <Tabs defaultValue="all">
        <TabsList variant="line">
          <TabsTrigger value="all">All 6</TabsTrigger>
          <TabsTrigger value="unpaid">Not paid 4</TabsTrigger>
          <TabsTrigger value="overdue">Overdue 3</TabsTrigger>
        </TabsList>
      </Tabs>
    </div>
  );
}

export function OverlaysDemo() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Dialog>
        <DialogTrigger render={<Button variant="outline" />}>Dialog</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record a payment</DialogTitle>
            <DialogDescription>INV-00002 · Gulf Horizon Contracting · AED 5,764.50 owed</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="dlg-amt">Amount</Label>
              <Input id="dlg-amt" className="text-right tabular" defaultValue="5,764.50" />
            </div>
            <Alert tone="info">
              <Bell />
              <AlertDescription>The invoice will be marked Paid and the collection task closed.</AlertDescription>
            </Alert>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <DialogClose render={<Button />}>Record payment</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Sheet>
        <SheetTrigger render={<Button variant="outline" />}>Drawer</SheetTrigger>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Filters</SheetTitle>
            <SheetDescription>Narrow the invoice list.</SheetDescription>
          </SheetHeader>
          <div className="grid gap-3 px-4">
            <div className="grid gap-1.5">
              <Label htmlFor="sh-owner">Owner</Label>
              <NativeSelect id="sh-owner">
                <NativeSelectOption value="">Everyone</NativeSelectOption>
                <NativeSelectOption value="s">Sara Khan</NativeSelectOption>
              </NativeSelect>
            </div>
          </div>
          <SheetFooter>
            <Button>Apply</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" />}>
          Actions <ChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>INV-00006</DropdownMenuLabel>
          <DropdownMenuItem>
            <Pencil /> Edit <DropdownMenuShortcut>E</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem>
            <Download /> Download PDF
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive">
            <Trash2 /> Cancel invoice
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Popover>
        <PopoverTrigger render={<Button variant="outline" />}>
          <Filter /> Popover
        </PopoverTrigger>
        <PopoverContent>
          <PopoverHeader>
            <PopoverTitle>Due date</PopoverTitle>
            <PopoverDescription>Show invoices due in the next 30 days.</PopoverDescription>
          </PopoverHeader>
        </PopoverContent>
      </Popover>
      <Tooltip>
        <TooltipTrigger render={<Button variant="ghost" size="icon" aria-label="More" />}>
          <MoreHorizontal />
        </TooltipTrigger>
        <TooltipContent>More actions</TooltipContent>
      </Tooltip>
      <Button variant="outline" onClick={() => toast.success("Payment ZRV-2026-0004 recorded", { description: "Invoice INV-00002 is now paid." })}>
        Toast: success
      </Button>
      <Button variant="outline" onClick={() => toast.error("Could not send the quote", { description: "The customer has no email address." })}>
        Toast: error
      </Button>
    </div>
  );
}

export function FeedbackDemo() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="grid gap-2">
        <Alert tone="success">
          <AlertTitle>Invoice issued</AlertTitle>
        </Alert>
        <Alert tone="warning">
          <AlertDescription>The trial ends in 5 days. Choose a plan to keep your data.</AlertDescription>
        </Alert>
        <Alert tone="danger">
          <AlertDescription>3 invoices are overdue: AED 20,191.50.</AlertDescription>
        </Alert>
        <Alert tone="ai">
          <Sparkles />
          <AlertDescription>Suggested: follow up Palm Grove today, they opened the quote twice.</AlertDescription>
        </Alert>
      </div>
      <div className="grid content-start gap-2 rounded-lg border bg-card p-3" aria-label="Loading example">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-2/3" />
      </div>
    </div>
  );
}
